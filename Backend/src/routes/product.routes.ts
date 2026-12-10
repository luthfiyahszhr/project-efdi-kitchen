import { Router } from 'express';
import { authenticate, authorize, optionalAuth } from '../middlewares/auth';
import * as ctrl from '../controllers/tsd-public.controller';
import { positiveId, validateBody } from '../middlewares/validate';
import {
  catalogSearchSchema,
  createReviewSchema,
  emptyBodySchema,
} from '../validators/tsd.validator';

const router = Router();

router.post('/cari', validateBody(catalogSearchSchema), ctrl.catalogSearch);
router.post('/:id_produk/detail', positiveId, validateBody(emptyBodySchema), ctrl.catalogDetail);
router.post('/:id_produk/ulasan', positiveId, optionalAuth, validateBody(emptyBodySchema), ctrl.listProductReviews);
router.post('/:id_produk/ulasan/buat', positiveId, authenticate, authorize('Customer'), validateBody(createReviewSchema), ctrl.createProductReview);
router.post('/:id_produk', positiveId, validateBody(emptyBodySchema), ctrl.catalogDetail);

export default router;
