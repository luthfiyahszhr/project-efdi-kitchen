import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { postApi, TsdEndpoints } from '../../services/api';
import type { ProductReviewsResponse } from '../../types/domain';
import { formatTanggalIndonesia, formatTanggalWaktuWib } from '../../utils/format';
import { Button, Select, Textarea } from './FormControls';

const RATING_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang',
  3: 'Cukup',
  4: 'Puas',
  5: 'Sangat Puas',
};

const StarDisplay: React.FC<{ rating: number; size?: 'sm' | 'md' }> = ({
  rating,
  size = 'sm',
}) => {
  const cls = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`Rating ${rating} dari 5 bintang`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(rating);
        return (
          <Star
            key={star}
            className={`${cls} ${
              filled
                ? 'fill-[#D99B26] text-[#D99B26]'
                : 'fill-transparent text-[#CFC9BC]'
            }`}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );
};

export const ProductReviewsSection: React.FC<{
  productId: number;
  productName: string;
  onReviewsChanged?: () => void;
}> = ({ productId, productName, onReviewsChanged }) => {
  const { currentUser, pushToast } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const isStaff = currentUser?.role === 'Admin' || currentUser?.role === 'Owner';
  const isCustomer = currentUser?.role === 'Customer';

  const [data, setData] = useState<ProductReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Customer composer state
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [komentar, setKomentar] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Admin reply & moderation state
  const [replyingId, setReplyingId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState('');
  const [busyReviewId, setBusyReviewId] = useState<number | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await postApi<ProductReviewsResponse>(
        TsdEndpoints.katalog.ulasan(productId),
        {}
      );
      setData(res);
      if (res.eligible_orders.length > 0) {
        setSelectedOrderId((prev) =>
          res.eligible_orders.some((o) => String(o.id_pesanan) === prev)
            ? prev
            : String(res.eligible_orders[0].id_pesanan)
        );
      } else {
        setSelectedOrderId('');
      }
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Gagal memuat ulasan menu.'
      );
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadReviews();
      }
    });
    return () => {
      active = false;
    };
  }, [loadReviews, currentUser?.id]);

  useEffect(() => {
    if (!loading && location.hash === '#ulasan') {
      const el = document.getElementById('ulasan');
      if (el) {
        window.requestAnimationFrame(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }
  }, [loading, location.hash]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const orderIdNum = Number(selectedOrderId);
    if (!Number.isInteger(orderIdNum) || orderIdNum < 1) {
      setSubmitError('Pilih pesanan selesai yang ingin Anda ulas.');
      return;
    }
    if (rating < 1 || rating > 5) {
      setSubmitError('Pilih rating antara 1 hingga 5 bintang.');
      return;
    }
    if (komentar.trim().length < 3) {
      setSubmitError('Tulis ulasan minimal 3 karakter.');
      return;
    }

    setIsSubmitting(true);
    try {
      await postApi(TsdEndpoints.katalog.buatUlasan(productId), {
        id_pesanan: orderIdNum,
        rating,
        komentar: komentar.trim(),
      });
      setKomentar('');
      setRating(5);
      pushToast({
        type: 'success',
        title: 'Ulasan Berhasil Dikirim',
        message: `Terima kasih telah mengulas ${productName}.`,
      });
      await loadReviews();
      onReviewsChanged?.();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Gagal mengirim ulasan.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveReply = async (reviewId: number) => {
    setReplyError('');
    if (replyText.trim().length < 2) {
      setReplyError('Balasan minimal 2 karakter.');
      return;
    }
    setBusyReviewId(reviewId);
    try {
      await postApi(TsdEndpoints.admin.balasUlasan(reviewId), {
        balasan: replyText.trim(),
      });
      setReplyingId(null);
      setReplyText('');
      pushToast({
        type: 'success',
        title: 'Balasan Tersimpan',
        message: 'Tanggapan resmi Efdi Kitchen berhasil diperbarui.',
      });
      await loadReviews();
    } catch (error) {
      setReplyError(
        error instanceof Error ? error.message : 'Gagal menyimpan balasan.'
      );
    } finally {
      setBusyReviewId(null);
    }
  };

  const handleToggleVisibility = async (reviewId: number, nextVisible: boolean) => {
    setBusyReviewId(reviewId);
    try {
      await postApi(TsdEndpoints.admin.moderasiUlasan(reviewId), {
        tampil: nextVisible,
      });
      pushToast({
        type: 'info',
        title: nextVisible ? 'Ulasan Ditampilkan' : 'Ulasan Disembunyikan',
        message: nextVisible
          ? 'Ulasan kembali tampil untuk pelanggan.'
          : 'Ulasan disembunyikan dari tampilan publik dan dicatat di Audit Log.',
      });
      await loadReviews();
      onReviewsChanged?.();
    } catch (error) {
      pushToast({
        type: 'error',
        title: 'Moderasi Gagal',
        message:
          error instanceof Error ? error.message : 'Gagal mengubah status ulasan.',
      });
    } finally {
      setBusyReviewId(null);
    }
  };

  const eligibleOrders = data?.eligible_orders ?? [];
  const reviews = data?.ulasan ?? [];
  const totalCount = data?.jumlah_ulasan ?? 0;
  const avgRating = data?.rata_rating ?? null;
  const activeStarPreview = hoverRating || rating;

  return (
    <section
      id="ulasan"
      className="mt-10 scroll-mt-24 border-t border-[#DFDBD0] pt-8 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow-label text-[#205236]">Ulasan Pelanggan</p>
          <h2 className="font-brand mt-1 text-2xl font-bold text-[#1D2820]">
            Ulasan Pembeli Terverifikasi
          </h2>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-3.5 py-1.5 text-xs font-semibold text-[#205236] tabular-nums">
          <Star className="h-3.5 w-3.5 fill-[#D99B26] text-[#D99B26]" aria-hidden="true" />
          {avgRating !== null && totalCount > 0 ? (
            <span>
              {avgRating.toFixed(1)} · {totalCount} Ulasan
            </span>
          ) : (
            <span>Belum ada ulasan</span>
          )}
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Top Row: Rating Summary + Write Review Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Summary Card */}
        <div className="card-editorial rounded-2xl p-5 sm:p-6 lg:col-span-5 space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#DFDBD0] bg-[#FBF9F5] px-5 py-3.5 text-center">
              <span className="text-3xl font-bold tracking-tight text-[#1D2820] tabular-nums">
                {avgRating !== null ? avgRating.toFixed(1) : '—'}
              </span>
              <span className="text-[11px] font-medium text-[#525E54]">
                dari 5.0
              </span>
            </div>
            <div className="space-y-1">
              <StarDisplay rating={avgRating ?? 0} size="md" />
              <p className="text-sm font-semibold text-[#1D2820] tabular-nums">
                {totalCount > 0
                  ? `Berdasarkan ${totalCount} pembeli terverifikasi`
                  : 'Belum ada penilaian'}
              </p>
              <p className="text-xs text-[#525E54]">
                Hanya pelanggan yang menyelesaikan pesanan menu ini yang dapat mengulas.
              </p>
            </div>
          </div>

          {/* Star distribution */}
          <div className="space-y-2 border-t border-[#EFECE4] pt-4">
            {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
              const count = data?.distribusi[starKey] ?? 0;
              const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
              return (
                <div key={starKey} className="flex items-center gap-2.5 text-xs">
                  <span className="inline-flex w-8 items-center gap-1 font-semibold text-[#1D2820] tabular-nums">
                    {starKey}
                    <Star className="h-3 w-3 fill-[#D99B26] text-[#D99B26]" aria-hidden="true" />
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE4]">
                    <div
                      className="h-full rounded-full bg-[#D99B26] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 text-right font-medium text-[#525E54] tabular-nums">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Review Composer / Eligibility Info */}
        <div className="card-editorial rounded-2xl p-5 sm:p-6 lg:col-span-7">
          {isCustomer && eligibleOrders.length > 0 ? (
            <form onSubmit={handleSubmitReview} noValidate className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-brand text-lg font-semibold text-[#1D2820]">
                  Tulis Ulasan Anda
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#205236]">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Pembelian Terverifikasi
                </span>
              </div>

              {eligibleOrders.length > 1 ? (
                <Select
                  id="review-order-select"
                  label="Pilih Pesanan Selesai"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                >
                  {eligibleOrders.map((o) => (
                    <option key={o.id_pesanan} value={o.id_pesanan}>
                      {o.kode_pesanan} • Acara {formatTanggalIndonesia(o.tanggal_acara)}
                    </option>
                  ))}
                </Select>
              ) : (
                <p className="text-xs text-[#525E54]">
                  Mengulas untuk pesanan{' '}
                  <strong className="code-reference text-[#1D2820]">
                    {eligibleOrders[0].kode_pesanan}
                  </strong>{' '}
                  ({formatTanggalIndonesia(eligibleOrders[0].tanggal_acara)}).
                </p>
              )}

              <div>
                <span className="block text-[13px] font-semibold text-[#1D2820]">
                  Pilih Rating <span className="text-[#B42318]">*</span>
                </span>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1" role="radiogroup" aria-label="Pilih jumlah bintang">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = star <= activeStarPreview;
                      return (
                        <button
                          key={star}
                          type="button"
                          role="radio"
                          aria-checked={rating === star}
                          aria-label={`${star} bintang — ${RATING_LABELS[star]}`}
                          onMouseEnter={() => setHoverRating(star)}
                          onMouseLeave={() => setHoverRating(0)}
                          onClick={() => setRating(star)}
                          className="rounded-lg p-1 transition-transform hover:scale-110 cursor-pointer"
                        >
                          <Star
                            className={`h-7 w-7 ${
                              active
                                ? 'fill-[#D99B26] text-[#D99B26]'
                                : 'fill-transparent text-[#CFC9BC]'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="rounded-full bg-[#FEF7E0] px-2.5 py-0.5 text-xs font-semibold text-[#855800] tabular-nums">
                    {activeStarPreview}/5 · {RATING_LABELS[activeStarPreview]}
                  </span>
                </div>
              </div>

              <Textarea
                id="review-komentar"
                label="Ulasan Anda"
                required
                rows={3}
                maxLength={1000}
                value={komentar}
                onChange={(e) => setKomentar(e.target.value)}
                placeholder="Ceritakan pengalaman rasa, porsi, kemasan, atau ketepatan waktu penyajian..."
                helper={`${komentar.trim().length}/1000 karakter`}
              />

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                loading={isSubmitting}
                disabled={isSubmitting}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {isSubmitting ? 'Mengirim ulasan...' : 'Kirim Ulasan'}
              </Button>
            </form>
          ) : isStaff ? (
            <div className="flex h-full flex-col justify-center space-y-2.5">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-3 py-1 text-xs font-semibold text-[#205236]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mode Pengelola ({currentUser?.role})
              </div>
              <h3 className="font-brand text-lg font-semibold text-[#1D2820]">
                Tanggapi &amp; Moderasi Ulasan Pelanggan
              </h3>
              <p className="text-sm leading-relaxed text-[#525E54]">
                Demi menjaga integritas rating, Admin dan Owner tidak dapat memberi
                penilaian pada menu sendiri. Anda dapat membalas ulasan pelanggan atau
                menyembunyikan ulasan yang tidak pantas melalui daftar di bawah ini.
              </p>
            </div>
          ) : isCustomer ? (
            <div className="flex h-full flex-col justify-center space-y-2.5">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#DFDBD0] bg-[#F4F2EC] px-3 py-1 text-xs font-semibold text-[#525E54]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Khusus Pembeli Terverifikasi
              </div>
              <h3 className="font-brand text-lg font-semibold text-[#1D2820]">
                Belum Ada Pesanan Selesai untuk Menu Ini
              </h3>
              <p className="text-sm leading-relaxed text-[#525E54]">
                Ulasan hanya dapat ditulis setelah Anda memesan menu ini dan status
                pesanan mencapai <strong className="text-[#1D2820]">Pesanan Selesai</strong>.
                Setiap pesanan selesai berhak memberikan 1 ulasan terverifikasi.
              </p>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-center space-y-3">
              <div className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#DFDBD0] bg-[#F4F2EC] px-3 py-1 text-xs font-semibold text-[#525E54]">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Ulasan Terverifikasi
              </div>
              <h3 className="font-brand text-lg font-semibold text-[#1D2820]">
                Pernah Memesan Menu Ini?
              </h3>
              <p className="text-sm leading-relaxed text-[#525E54]">
                Masuk ke akun pelanggan Anda untuk menuliskan ulasan setelah pesanan
                berstatus <strong className="text-[#1D2820]">Pesanan Selesai</strong>.
              </p>
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    navigate('/login', { state: { from: `/paket/${productId}` } })
                  }
                >
                  Masuk Akun Pelanggan
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reviews List */}
      <div className="space-y-3">
        <h3 className="eyebrow-label text-[#525E54]">
          Daftar Ulasan ({reviews.length})
        </h3>

        {loading ? (
          <div className="card-editorial rounded-2xl p-6 text-sm text-[#525E54]">
            Memuat ulasan menu...
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DFDBD0] bg-[#F4F2EC]/60 p-8 text-center">
            <MessageSquare
              className="mx-auto h-7 w-7 text-[#8D968E]"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-semibold text-[#1D2820]">
              Belum ada ulasan untuk menu ini
            </p>
            <p className="mt-1 text-xs text-[#525E54]">
              Ulasan pembeli terverifikasi akan muncul di sini setelah ada pesanan yang selesai diulas.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => {
              const isEditingReply = replyingId === rev.id_ulasan;
              const isBusy = busyReviewId === rev.id_ulasan;
              return (
                <article
                  key={rev.id_ulasan}
                  className={`card-editorial rounded-2xl p-5 space-y-3 ${
                    !rev.tampil ? 'border-[#F3D88C] bg-[#FEF7E0]/45' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#1D2820]">
                          {rev.nama_pelanggan}
                        </p>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-2 py-0.5 text-[11px] font-semibold text-[#205236]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Pembeli Terverifikasi
                        </span>
                        {!rev.tampil && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#F3D88C] bg-[#FEF7E0] px-2 py-0.5 text-[11px] font-semibold text-[#855800]">
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            Disembunyikan
                          </span>
                        )}
                      </div>
                      <StarDisplay rating={rev.rating} />
                    </div>

                    <div className="text-right text-xs text-[#525E54] tabular-nums">
                      <p>{formatTanggalWaktuWib(rev.dibuat_pada)}</p>
                      <p className="code-reference text-[11px] text-[#788279]">
                        {rev.kode_pesanan}
                      </p>
                    </div>
                  </div>

                  <p className="whitespace-pre-line text-sm leading-relaxed text-[#1D2820]">
                    {rev.komentar}
                  </p>

                  {/* Official Reply */}
                  {rev.balasan_admin && !isEditingReply && (
                    <div className="rounded-xl border border-[#DFDBD0] bg-[#F4F2EC] p-3.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#205236]">
                          Balasan Efdi Kitchen
                          {rev.role_pembalas ? ` · ${rev.role_pembalas}` : ''}
                        </p>
                        {rev.dibalas_pada && (
                          <span className="text-[11px] text-[#525E54] tabular-nums">
                            {formatTanggalWaktuWib(rev.dibalas_pada)}
                          </span>
                        )}
                      </div>
                      <p className="whitespace-pre-line text-xs leading-relaxed text-[#1D2820]">
                        {rev.balasan_admin}
                      </p>
                    </div>
                  )}

                  {/* Staff Inline Reply Editor */}
                  {isStaff && isEditingReply && (
                    <div className="rounded-xl border border-[#C6D9C3] bg-[#FBF9F5] p-3.5 space-y-3">
                      <Textarea
                        id={`reply-${rev.id_ulasan}`}
                        label="Tanggapan Resmi Efdi Kitchen"
                        rows={2}
                        maxLength={1000}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Tulis balasan ramah kepada pelanggan..."
                        error={replyError || undefined}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={isBusy}
                          disabled={isBusy}
                          onClick={() => void handleSaveReply(rev.id_ulasan)}
                        >
                          Simpan Balasan
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setReplyingId(null);
                            setReplyText('');
                            setReplyError('');
                          }}
                        >
                          Batal
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Staff Action Bar */}
                  {isStaff && !isEditingReply && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#EFECE4] pt-2.5">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setReplyingId(rev.id_ulasan);
                          setReplyText(rev.balasan_admin ?? '');
                          setReplyError('');
                        }}
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        {rev.balasan_admin ? 'Ubah Balasan' : 'Balas Ulasan'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void handleToggleVisibility(rev.id_ulasan, !rev.tampil)
                        }
                      >
                        {rev.tampil ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Sembunyikan
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Tampilkan Kembali
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
