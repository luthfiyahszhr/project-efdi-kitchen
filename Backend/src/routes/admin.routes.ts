import { Router } from 'express';
import { authenticate, authorize } from '../middlewares/auth';
import * as ctrl from '../controllers/tsd-admin.controller';
import { uploadProduct } from '../middlewares/upload';
import { validateBody, positiveId, parseMultipartData, validateUploadedImage } from '../middlewares/validate';
import {
  activeProductSchema,
  addonGroupSearchSchema, addonGroupFormSchema, addonOptionSearchSchema, addonOptionFormSchema,
  productAddonAttachSchema, productAddonDetachSchema, auditLogSearchSchema, inventoryUpdateSchema,
  cashPaymentSchema,
  customerSearchSchema,
  emptyBodySchema,
  inventoryCreateSchema,
  inventoryMutationSchema,
  inventorySearchSchema,
  minimumStockSchema,
  needsSchema,
  operationalSettingsSchema,
  optionalBranchSchema,
  orderSearchSchema,
  orderStatusSchema,
  paymentSearchSchema,
  paymentVerifySchema,
  pegawaiCreateSchema,
  pegawaiSearchSchema,
  pegawaiUpdateSchema,
  penggajianCreateSchema,
  penggajianPaySchema,
  penggajianSearchSchema,
  productFormSchema,
  purchaseCreateSchema,
  purchaseSearchSchema,
  replyReviewSchema,
  reportSchema,
  resetCustomerPasswordSchema,
  reviewVisibilitySchema,
  supplierActiveSchema,
  supplierFormSchema,
  supplierSearchSchema,
} from '../validators/tsd.validator';
import { lookupRateLimit } from '../middlewares/rateLimit';

const router = Router();
router.use(authenticate, authorize('Admin', 'Owner'));

router.post('/produk', authorize('Owner'), uploadProduct.single('foto'), validateUploadedImage, parseMultipartData, validateBody(productFormSchema), ctrl.createProduct);
router.put('/produk/:id_produk', authorize('Owner'), positiveId, uploadProduct.single('foto'), validateUploadedImage, parseMultipartData, validateBody(productFormSchema), ctrl.updateProduct);
router.patch('/produk/:id_produk/aktif', authorize('Owner'), positiveId, validateBody(activeProductSchema), ctrl.setProductActive);

router.post('/pembayaran/cari', lookupRateLimit, validateBody(paymentSearchSchema), ctrl.searchPayments);
router.post('/pembayaran/:id_pembayaran/bukti', positiveId, validateBody(emptyBodySchema), ctrl.viewPaymentProof);
router.post('/pembayaran/:id_pembayaran/verifikasi', positiveId, validateBody(paymentVerifySchema, (paths) => (
  paths.includes('alasan_penolakan') ? 'ERR-PAY-02' : 'ERR-VAL-06'
)), ctrl.verifyPayment);
router.post('/pesanan/:id_pesanan/pembayaran/tunai', positiveId, validateBody(cashPaymentSchema, (paths) => (
  paths.includes('nominal') ? 'ERR-PAY-05' : 'ERR-VAL-06'
)), ctrl.recordCashPayment);

router.post('/pesanan/cari', lookupRateLimit, validateBody(orderSearchSchema, (paths) => (
  paths.includes('tanggal_acara') ? 'ERR-VAL-04' : 'ERR-VAL-06'
)), ctrl.searchOrders);
router.patch('/pesanan/:id_pesanan/status', positiveId, validateBody(orderStatusSchema, (paths) => (
  paths.includes('alasan_pembatalan') ? 'ERR-ORD-05' : 'ERR-VAL-06'
)), ctrl.updateOrderStatus);

router.post('/kebutuhan/hitung', validateBody(needsSchema, (paths) => (
  paths.includes('tanggal') ? 'ERR-VAL-04' : 'ERR-VAL-06'
)), ctrl.calculateNeeds);
router.post('/kebutuhan/input-stok', validateBody(emptyBodySchema), ctrl.openStockInput);
router.post('/stok/cari', validateBody(inventorySearchSchema), ctrl.searchInventory);
router.post('/item', validateBody(inventoryCreateSchema), ctrl.createInventoryItem);
router.post('/stok/:id_item/mutasi', positiveId, validateBody(inventoryMutationSchema), ctrl.mutateInventory);
router.patch('/stok/:id_item/batas-minimum', positiveId, validateBody(minimumStockSchema), ctrl.setMinimumStock);

router.put('/operasional', validateBody(operationalSettingsSchema, 'ERR-VAL-07'), ctrl.saveOperationalSettings);
router.post('/operasional/detail', validateBody(optionalBranchSchema), ctrl.operationalDetail);

router.post('/laporan/rekap', validateBody(reportSchema, (paths) => (
  paths.includes('tanggal') || paths.includes('bulan') ? 'ERR-VAL-04' : 'ERR-VAL-06'
)), authorize('Owner'), ctrl.financeReport);

router.post('/customer/cari', lookupRateLimit, validateBody(customerSearchSchema), ctrl.searchCustomers);
router.post('/customer/:id_pengguna/reset-password', positiveId, validateBody(resetCustomerPasswordSchema, 'ERR-VAL-01'), ctrl.resetCustomerPassword);

router.post('/grup-addon/cari', validateBody(addonGroupSearchSchema), ctrl.searchAddonGroups);
router.post('/grup-addon', authorize('Owner'), validateBody(addonGroupFormSchema), ctrl.createAddonGroup);
router.put('/grup-addon/:id_grup_addon', authorize('Owner'), positiveId, validateBody(addonGroupFormSchema), ctrl.updateAddonGroup);
router.post('/opsi-addon/cari', validateBody(addonOptionSearchSchema), ctrl.searchAddonOptions);
router.post('/opsi-addon', authorize('Owner'), validateBody(addonOptionFormSchema), ctrl.createAddonOption);
router.put('/opsi-addon/:id_opsi', authorize('Owner'), positiveId, validateBody(addonOptionFormSchema), ctrl.updateAddonOption);
router.post('/produk/:id_produk/grup-addon', authorize('Owner'), positiveId, validateBody(productAddonAttachSchema), ctrl.attachAddonGroup);
router.patch('/produk/:id_produk/grup-addon', authorize('Owner'), positiveId, validateBody(productAddonDetachSchema), ctrl.detachAddonGroup);
router.post('/pesanan/:id_pesanan/detail', positiveId, validateBody(emptyBodySchema), ctrl.orderDetail);
router.put('/item/:id_item', positiveId, validateBody(inventoryUpdateSchema), ctrl.updateInventoryItem);
router.patch('/item/:id_item/aktif', positiveId, validateBody(activeProductSchema), ctrl.setInventoryItemActive);
router.post('/ulasan/:id_ulasan/balas', positiveId, validateBody(replyReviewSchema), ctrl.replyReview);
router.post('/ulasan/:id_ulasan/visibilitas', positiveId, validateBody(reviewVisibilitySchema), ctrl.setReviewVisibility);
router.post('/audit-log', authorize('Owner'), validateBody(auditLogSearchSchema), ctrl.auditLog);

router.post('/supplier/cari', validateBody(supplierSearchSchema), ctrl.searchSuppliers);
router.post('/supplier', authorize('Owner'), validateBody(supplierFormSchema), ctrl.createSupplier);
router.put('/supplier/:id_supplier', authorize('Owner'), positiveId, validateBody(supplierFormSchema), ctrl.updateSupplier);
router.patch('/supplier/:id_supplier/aktif', authorize('Owner'), positiveId, validateBody(supplierActiveSchema), ctrl.setSupplierActive);

router.post('/pembelian-supplier/cari', validateBody(purchaseSearchSchema), ctrl.searchSupplierPurchases);
router.post('/pembelian-supplier', validateBody(purchaseCreateSchema), ctrl.createSupplierPurchase);

router.post('/pegawai/cari', validateBody(pegawaiSearchSchema), ctrl.searchPegawai);
router.post('/pegawai', authorize('Owner'), validateBody(pegawaiCreateSchema), ctrl.createPegawai);
router.put('/pegawai/:id_pengguna', authorize('Owner'), positiveId, validateBody(pegawaiUpdateSchema), ctrl.updatePegawai);

router.post('/penggajian/cari', validateBody(penggajianSearchSchema), ctrl.searchPenggajian);
router.post('/penggajian', authorize('Owner'), validateBody(penggajianCreateSchema), ctrl.createPenggajian);
router.patch('/penggajian/:id_penggajian/bayar', authorize('Owner'), positiveId, validateBody(penggajianPaySchema), ctrl.markPenggajianPaid);

export default router;
