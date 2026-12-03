const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const db = require('../dist/config/database');
const validators = require('../dist/validators/tsd.validator');
const auth = require('../dist/validators/auth.validator');
const orders = require('../dist/services/pesanan.service');
const inventory = require('../dist/services/inventaris.service');
const operational = require('../dist/services/operasional.service');
const addons = require('../dist/services/addon.service');
const sessions = require('../dist/services/session.service');
const admin = require('../dist/controllers/tsd-admin.controller');
const { errorHandler } = require('../dist/middlewares/errorHandler');
const { nowWIB } = require('../dist/utils/datetime');

function fakeDatabase(t, handler) {
  const calls = [];
  const events = [];
  const pool = { on() {}, request() { return new db.sql.Request(pool); }, async close() {} };
  t.mock.method(db.sql.ConnectionPool.prototype, 'connect', async () => pool);
  for (const method of ['begin', 'commit', 'rollback']) {
    t.mock.method(db.sql.Transaction.prototype, method, async function () { events.push(method); return this; });
  }
  t.mock.method(db.sql.Request.prototype, 'query', async function (query) {
    const params = Object.fromEntries(Object.entries(this.parameters).map(([key, p]) => [key, p.value]));
    calls.push({ query, params, request: this });
    const rows = query.includes('sp_set_session_context') && !query.includes('EXEC dbo.') ? [] : await handler(query, params);
    return { recordset: rows, recordsets: [rows], rowsAffected: [1] };
  });
  t.after(async () => { await db.closePool(); t.mock.restoreAll(); });
  return { calls, events };
}

function response() {
  return { headersSent: false, setHeader() {}, status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; } };
}
async function endpoint(handler, body, extra = {}) {
  const res = response();
  await handler({ body, user: { id: 7, role: 'Owner' }, ip: '127.0.0.1', params: {}, ...extra }, res,
    (error) => { throw error; });
  return res.body.data;
}

const group = { id_produk: 1, id_grup_addon: 1, nama_grup: 'Kemasan', min_pilih: 1, maks_pilih: 1 };
const option = (id, price, isDefault = false) => ({ ...group, id_opsi: id, nama_opsi: `Opsi ${id}`, harga_tambahan: price, is_default: isDefault });
const payload = (detail) => ({ nama_pelanggan: 'Sari', no_kontak: '081234567890',
  tanggal_acara: nowWIB().add(2, 'day').format('YYYY-MM-DD'), waktu_acara: '10:00', detail });
function orderDatabase(t, options, percent = 30, price = '100.25') {
  let nextDetail = 0;
  t.mock.method(operational, 'cekStatus', async () => ({ status: 'BUKA' }));
  return fakeDatabase(t, (query) => {
    if (query.includes('SELECT id_produk, nama_paket')) return [{ id_produk: 1, nama_paket: 'Paket', harga_per_porsi: price }];
    if (query.includes('FROM dbo.produk_grup_addon pg')) return options;
    if (query.includes('SELECT persen_dp')) return [{ persen_dp: percent }];
    if (query.includes('SELECT TOP 1 id_pesanan')) return [];
    if (query.includes('INSERT INTO dbo.pesanan')) return [{ id_pesanan: 91 }];
    if (query.includes('INSERT INTO dbo.detail_pesanan (')) return [{ id_detail: ++nextDetail }];
    if (query.includes('MAX(CAST(RIGHT(nomor_nota')) return [{ terakhir: 0 }];
    if (/INSERT INTO dbo.(detail_pesanan_addon|nota_digital|riwayat_status_pesanan|log_aktivitas)/.test(query)) return [];
    throw Error(`Unexpected query: ${query}`);
  });
}

test('email accepts 150 characters, rejects usernames and 151 characters for both login aliases', () => {
  const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(21)}`;
  assert.equal(email.length, 150);
  for (const field of ['email', 'kredensial']) {
    assert.equal(auth.loginSchema.safeParse({ [field]: email, password: 'password123' }).success, true);
    assert.equal(auth.loginSchema.safeParse({ [field]: email + 'c', password: 'password123' }).success, false);
    assert.equal(auth.loginSchema.safeParse({ [field]: 'admin', password: 'password123' }).success, false);
  }
});

test('payment capacity is DECIMAL(14,2), order option IDs default to [], invalid IDs are rejected', () => {
  assert.equal(validators.cashPaymentSchema.safeParse({ jenis: 'DP', nominal: '999999999999.99' }).success, true);
  assert.equal(validators.cashPaymentSchema.safeParse({ jenis: 'DP', nominal: '1000000000000.00' }).success, false);
  const body = { ...payload([{ id_produk: 1, jumlah_porsi: 1 }]), kanal: 'ONLINE' };
  assert.deepEqual(validators.createOrderSchema.parse(body).detail[0].opsi_addon_ids, []);
  body.detail[0].opsi_addon_ids = [-1];
  assert.equal(validators.createOrderSchema.safeParse(body).success, false);
  assert.equal(validators.inventorySearchSchema.parse({}).aktif, true);
  assert.equal(validators.inventorySearchSchema.parse({ aktif: false }).aktif, false);
});

test('each transaction overwrites pooled context, including guest NULL, and rolls back failures', async (t) => {
  const { calls, events } = fakeDatabase(t, () => []);
  await db.withTransaction(async () => 'ok', { actorId: 7, ip: '127.0.0.1' });
  await db.withTransaction(async () => 'guest');
  await assert.rejects(db.withTransaction(async () => { throw Error('fail'); }), /fail/);
  assert.deepEqual(calls.map((c) => c.params), [
    { actorId: 7, ip: '127.0.0.1' }, { actorId: null, ip: null }, { actorId: null, ip: null },
  ]);
  assert.ok(calls.every((c) => c.request.parent instanceof db.sql.Transaction));
  assert.deepEqual(events, ['begin', 'commit', 'begin', 'commit', 'begin', 'rollback']);
});

test('different add-ons stay separate; defaults merge with identical explicit choices; DP rounds up in Rupiah', async (t) => {
  const { calls } = orderDatabase(t, [option(1, '0.10', true), option(2, '0.20')]);
  const result = await orders.create({ user: { id: 7, role: 'Customer' }, ip: '127.0.0.1', payload: payload([
    { id_produk: 1, jumlah_porsi: 2 },
    { id_produk: 1, jumlah_porsi: 3, opsi_addon_ids: [1, 1] },
    { id_produk: 1, jumlah_porsi: 1, opsi_addon_ids: [2] },
  ]) });
  assert.equal(result.rincian.length, 2);
  assert.deepEqual(result.rincian.map((d) => d.jumlah_porsi), [5, 1]);
  assert.equal(result.total_tagihan, '602.20');
  assert.equal(result.nominal_dp, '181.00');
  assert.equal(result.nota.sisa_pembayaran, '421.20');
  assert.deepEqual(result.rincian.map((d) => d.addons[0].id_opsi), [1, 2]);
  assert.equal(calls.filter((c) => c.query.includes('INSERT INTO dbo.detail_pesanan_addon')).length, 2);
});

test('option order does not split identical sets', async (t) => {
  orderDatabase(t, [{ ...option(1, 0), min_pilih: 0, maks_pilih: 2 }, { ...option(2, 0), min_pilih: 0, maks_pilih: 2 }]);
  const result = await orders.create({ user: { id: 7, role: 'Customer' }, payload: payload([
    { id_produk: 1, jumlah_porsi: 1, opsi_addon_ids: [2, 1] },
    { id_produk: 1, jumlah_porsi: 2, opsi_addon_ids: [1, 2] },
  ]) });
  assert.equal(result.rincian.length, 1);
  assert.equal(result.rincian[0].jumlah_porsi, 3);
});

for (const [name, options, ids] of [
  ['required group with no active options', [{ ...group, id_opsi: null }], []],
  ['missing defaults', [option(1, 0)], []],
  ['too many defaults', [option(1, 0, true), option(2, 0, true)], []],
  ['inactive or foreign option', [option(1, 0, true)], [99]],
  ['more than maks_pilih', [option(1, 0), option(2, 0)], [1, 2]],
]) {
  test(`reject ${name} without inserting an order`, async (t) => {
    const { calls, events } = orderDatabase(t, options);
    await assert.rejects(orders.create({ user: { id: 7, role: 'Customer' },
      payload: payload([{ id_produk: 1, jumlah_porsi: 1, opsi_addon_ids: ids }]) }),
      (error) => error.code === 'ERR-VAL-06' && error.httpStatus === 422);
    assert.ok(!calls.some((c) => c.query.includes('INSERT INTO dbo.pesanan')));
    assert.equal(events.at(-1), 'rollback');
  });
}

test('merged portions and total cannot overflow SQL column capacity', async (t) => {
  orderDatabase(t, [], 50, '9999999999.99');
  await assert.rejects(orders.create({ user: { id: 7, role: 'Customer' },
    payload: payload([{ id_produk: 1, jumlah_porsi: 101 }]) }), (error) => error.code === 'ERR-VAL-03');
});

test('existing persen_dp is preserved when an older client saves operational settings', async (t) => {
  const { calls } = fakeDatabase(t, (query) => query.includes('SELECT persen_dp') ? [{ persen_dp: 35 }] : []);
  const result = await endpoint(admin.saveOperationalSettings, { mode_pemesanan: 'DIBUKA_MANUAL', jadwal: [] });
  assert.equal(result.persen_dp, 35);
  assert.equal(result.status, 'BUKA');
  const update = calls.find((c) => c.query.includes('UPDATE dbo.pengaturan_pemesanan'));
  assert.equal(update.params.persenDp, null);
  assert.match(update.query, /COALESCE\(@persenDp, persen_dp\)/);
});

test('stock shortage reports ingredient details and rolls back without stock mutation', async (t) => {
  const { calls, events } = fakeDatabase(t, (query) => {
    if (query.includes('SELECT role')) return [{ role: 'Admin' }];
    if (query.includes('SELECT id_pesanan, status_pesanan')) return [{ id_pesanan: 91, status_pesanan: 'PESANAN_BARU', status_pembayaran: 'DP_DITERIMA' }];
    if (query.includes('SELECT TOP 1 id_mutasi')) return [];
    if (query.includes('SUM(k.jumlah)')) return [{ id_item: 2, total_kebutuhan: 3 }];
    if (query.includes('SELECT id_item, nama_item')) return [{ id_item: 2, nama_item: 'Box add-on', satuan: 'pcs', stok_saat_ini: 1 }];
    throw Error('Unexpected query');
  });
  await assert.rejects(inventory.consumeStock({ user: { id: 7, role: 'Admin' }, kode: 'EFD-ABC123' }),
    (error) => error.code === 'ERR-STK-01' && error.fields['2'].includes('Box add-on'));
  assert.equal(events.at(-1), 'rollback');
  assert.ok(!calls.some((c) => c.query.includes('INSERT INTO dbo.mutasi_stok')));
});

test('custom SQL THROW wins over generic batch errors; all 51001..51046 map to business HTTP errors', () => {
  for (let number = 51001; number <= 51046; number++) {
    const res = response();
    errorHandler({ number: 3609, message: 'Batch aborted', precedingErrors: [{ number, message: 'Business rule' }] }, {}, res, () => {});
    assert.ok([403, 404, 409, 422].includes(res.statusCode), String(number));
    assert.equal(res.body.error.message, 'Business rule');
  }
});

test('audit filters reject timezone-less timestamps and reversed bounds', () => {
  assert.equal(validators.auditLogSearchSchema.safeParse({ dari: '2026-12-01T10:00:00' }).success, false);
  assert.equal(validators.auditLogSearchSchema.safeParse({ dari: '2026-12-02', sampai: '2026-12-01' }).success, false);
  assert.equal(validators.auditLogSearchSchema.safeParse({ dari: '2026-12-01T10:00:00+07:00' }).success, true);
});

test('audit endpoint uses SP and converts WIB input dates to UTC and UTC output to WIB', async (t) => {
  const { calls } = fakeDatabase(t, () => [{ id_log: '1', waktu: new Date('2026-12-01T03:00:00Z') }]);
  const result = await endpoint(admin.auditLog, validators.auditLogSearchSchema.parse({ dari: '2026-12-01', sampai: '2026-12-02' }));
  assert.equal(calls[0].params.dari.toISOString(), '2026-11-30T17:00:00.000Z');
  assert.match(calls[0].query, /EXEC dbo.sp_lihat_audit_log/);
  assert.equal(result[0].waktu, '2026-12-01T10:00:00+07:00');
});

test('OpenAPI exposes every new endpoint with validator-backed request schemas', () => {
  const spec = require('../dist/config/swagger').swaggerSpec;
  assert.ok(spec.paths['/api/admin/audit-log'].post);
  assert.ok(spec.paths['/api/admin/opsi-addon/{id_opsi}'].put);
  assert.ok(spec.paths['/api/admin/produk/{id_produk}/grup-addon'].patch);
  assert.ok(spec.paths['/api/admin/item/{id_item}/aktif'].patch);
  assert.equal(spec.paths['/api/admin/produk/{id_produk}/grup-addon'].delete, undefined);
  assert.equal(spec.paths['/api/admin/item/{id_item}'].delete, undefined);
  assert.equal(spec.paths['/api/katalog/{id_produk}'].get, undefined);
  assert.ok(Object.values(spec.paths).every((path) => path.delete === undefined));
  assert.equal(spec.components.schemas.loginSchema.properties.email.maxLength, 150);
  assert.ok(spec.components.schemas.createOrderSchema.properties.detail.items.properties.opsi_addon_ids);
});

test('latest SQL schema soft-deactivates product add-on mappings and filters them from the menu view', () => {
  const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'db', '(02)-schema.sql'), 'utf8');
  assert.match(schema, /aktif\s+BIT\s+NOT NULL CONSTRAINT DF_produk_grup_addon_aktif DEFAULT 1/);
  assert.match(schema, /COL_LENGTH\(N'dbo\.produk_grup_addon', N'aktif'\) IS NULL/);
  assert.match(schema, /aktif\s+BIT\s+NOT NULL CONSTRAINT DF_komposisi_paket_aktif DEFAULT 1/);
  assert.match(schema, /aktif\s+BIT\s+NOT NULL CONSTRAINT DF_komposisi_addon_aktif DEFAULT 1/);
  const menuView = schema.split('CREATE OR ALTER VIEW dbo.v_menu_addon AS')[1].split('\nGO')[0];
  assert.match(menuView, /pg\.aktif = 1/);
  assert.match(schema, /kp\.aktif = 1/);
  assert.match(schema, /ka\.aktif = 1/);
});

test('seed script commits once and skips repeat execution', () => {
  const seed = fs.readFileSync(path.join(__dirname, '..', '..', 'db', '(03)-seed.sql'), 'utf16le');
  assert.match(seed, /SEED_AWAL_SELESAI/);
  assert.match(seed, /BEGIN TRY[\s\S]*BEGIN TRANSACTION;[\s\S]*COMMIT TRANSACTION;[\s\S]*ROLLBACK TRANSACTION;/);
  assert.doesNotMatch(seed, /^\s*GO\s*$/m);
});


test('payment verification delegates snapshot rules to SP and keeps the API response', async (t) => {
  const payments = require('../dist/services/pembayaran.service');
  const { calls } = fakeDatabase(t, () => [{ id_pembayaran: 8, status: 'DITERIMA', status_pesanan: 'PESANAN_BARU', status_pembayaran: 'DP_DITERIMA' }]);
  const result = await payments.verify({ user: { id: 7, role: 'Owner' }, idPembayaran: 8, aksi: 'DITERIMA', ip: '127.0.0.1' });
  assert.equal(result.status_pembayaran, 'DP_DITERIMA');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.keputusan, 'TERIMA');
  assert.equal(calls[0].params.__ctxActor, 7);
  assert.match(calls[0].query, /EXEC dbo.sp_verifikasi_pembayaran/);
});

test('cash DP uses invoice snapshot even after operational DP percentage changes', async (t) => {
  const { calls } = fakeDatabase(t, (query) => {
    if (query.includes('SELECT id_pesanan, kanal')) return [{ id_pesanan: 91, kanal: 'DATANG_LANGSUNG', status_pesanan: 'MENUNGGU_DP', status_pembayaran: 'BELUM_BAYAR', total_harga: 1000 }];
    if (query.includes('SELECT TOP 1 id_pembayaran')) return [];
    if (query.includes('SUM(nominal)')) return [{ total: 0 }];
    if (query.includes('SELECT nominal_dp')) return [{ nominal_dp: 300 }];
    if (query.includes('INSERT INTO dbo.pembayaran')) return [{ id_pembayaran: 12 }];
    if (query.includes('UPDATE dbo.pesanan') || query.includes('INSERT INTO dbo.riwayat_status') || query.includes('INSERT INTO dbo.log_aktivitas')) return [];
    throw Error(`Unexpected query ${query}`);
  });
  const extra = { params: { id_pesanan: '91' } };
  await assert.rejects(endpoint(admin.recordCashPayment, { jenis: 'DP', nominal: '299.99' }, extra), (e) => e.code === 'ERR-PAY-05');
  const result = await endpoint(admin.recordCashPayment, { jenis: 'DP', nominal: '300.00' }, extra);
  assert.equal(result.status_pembayaran, 'DP_DITERIMA');
  assert.ok(!calls.some((c) => c.query.includes('pengaturan_pemesanan')));
  const insert = calls.find((c) => c.query.includes('INSERT INTO dbo.pembayaran'));
  assert.equal(insert.request.parameters.nominal.precision, 14);
});

test('inventory used by add-on recipes cannot change unit and soft-deactivation preserves the row', async (t) => {
  const { calls } = fakeDatabase(t, (query) => {
    if (query.includes('SELECT satuan')) return [{ id_item: 2, satuan: 'pcs', digunakan: 1 }];
    if (query.includes('SELECT id_item, aktif')) return [{ id_item: 2, aktif: true }];
    return [];
  });
  await assert.rejects(endpoint(admin.updateInventoryItem, { satuan: 'kg' }, { params: { id_item: '2' } }), (e) => e.code === 'ERR-STK-04');
  const result = await endpoint(admin.setInventoryItemActive, { aktif: false }, { params: { id_item: '2' } });
  assert.deepEqual(result, { id_item: 2, aktif: false });
  assert.ok(calls.some((c) => /UPDATE dbo\.item_inventaris\s+SET aktif = @aktif/.test(c.query)));
  assert.ok(!calls.some((c) => /DELETE FROM dbo\.item_inventaris/.test(c.query)));
});

test('inactive inventory is filtered by default and can be retrieved for restoration', async (t) => {
  const { calls } = fakeDatabase(t, (query) => query.includes('COUNT(*)')
    ? [{ total: 1 }]
    : [{ id_item: 2, nama_item: 'Bahan lama', tipe: 'BAHAN_BAKU', satuan: 'kg', stok_saat_ini: 0, batas_minimum: null, aktif: false, info: 'ERR-STK-05' }]);
  const result = await endpoint(admin.searchInventory, {
    kata_kunci: '',
    aktif: false,
    page: 1,
    page_size: 20,
  });
  assert.equal(result.items[0].aktif, false);
  assert.ok(calls.every((call) => call.params.active === false));
  assert.ok(calls.every((call) => /aktif = @active/.test(call.query)));
});

test('soft-detaching and reattaching a product add-on mapping updates its active flag', async (t) => {
  const { calls } = fakeDatabase(t, (query) => {
    if (query.includes('SELECT id_produk FROM dbo.produk')) return [{ id_produk: 1 }];
    if (query.includes('SELECT aktif FROM dbo.produk_grup_addon')) return [{ aktif: true }];
    if (query.includes('SELECT id_grup_addon FROM dbo.grup_addon')) return [{ id_grup_addon: 2 }];
    if (query.includes('SELECT urutan, aktif FROM dbo.produk_grup_addon')) return [{ urutan: 1, aktif: false }];
    return [];
  });
  const context = { actorId: 7, ip: '127.0.0.1' };
  const detached = await addons.detachProductAddonGroup(1, 2, context);
  const attached = await addons.attachProductAddonGroup(1, 2, 1, context);

  assert.deepEqual(detached, { id_produk: 1, id_grup_addon: 2, aktif: false });
  assert.deepEqual(attached, { id_produk: 1, id_grup_addon: 2, urutan: 1 });
  assert.equal(calls.filter((c) => /UPDATE dbo\.produk_grup_addon SET aktif = 0/.test(c.query)).length, 1);
  assert.equal(calls.filter((c) => /SET urutan = @urutan, aktif = 1/.test(c.query)).length, 1);
  assert.ok(!calls.some((c) => /DELETE FROM dbo\.produk_grup_addon/.test(c.query)));
});

test('updating add-on recipes soft-deactivates removed composition rows', async (t) => {
  const { calls } = fakeDatabase(t, (query) => {
    if (query.includes('SELECT id_opsi FROM dbo.opsi_addon')) return [{ id_opsi: 4 }];
    if (query.includes('SELECT id_grup_addon FROM dbo.grup_addon')) return [{ id_grup_addon: 2 }];
    if (query.includes('SELECT id_item, jumlah_per_porsi, aktif FROM dbo.komposisi_addon')) {
      return [{ id_item: 3, jumlah_per_porsi: '0.050', aktif: true }];
    }
    return [];
  });
  await addons.updateAddonOption(4, {
    id_grup_addon: 2,
    nama_opsi: 'Opsi baru',
    harga_tambahan: '0.00',
    is_default: false,
    urutan: 0,
    aktif: true,
    komposisi: [],
  }, { actorId: 7, ip: '127.0.0.1' });
  assert.ok(calls.some((c) => /UPDATE dbo\.komposisi_addon SET aktif = 0/.test(c.query)));
  assert.ok(!calls.some((c) => /DELETE FROM dbo\.komposisi_addon/.test(c.query)));
});

test('logout expires the API session without deleting its database row', async (t) => {
  const { calls } = fakeDatabase(t, () => []);
  await sessions.destroySession('a'.repeat(64));
  assert.match(calls[0].query, /UPDATE dbo\.ApiSession\s+SET expires_at = SYSUTCDATETIME\(\)/);
  assert.doesNotMatch(calls[0].query, /DELETE FROM dbo\.ApiSession/);
});

test('Owner audit route rejects Admin before executing the audit controller', () => {
  const router = require('../dist/routes/admin.routes').default;
  const route = router.stack.find((layer) => layer.route?.path === '/audit-log').route;
  const authorizeOwner = route.stack[0].handle;
  let error;
  authorizeOwner({ user: { id: 7, role: 'Admin' } }, response(), (e) => { error = e; });
  assert.equal(error.httpStatus, 403);
});
