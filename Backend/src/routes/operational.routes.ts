import { Router } from 'express';
import * as ctrl from '../controllers/tsd-public.controller';
import { validateBody } from '../middlewares/validate';
import { emptyBodySchema, optionalBranchSchema } from '../validators/tsd.validator';

const router = Router();

router.post('/status', validateBody(optionalBranchSchema), ctrl.operationalStatus);
router.post('/cabang', validateBody(emptyBodySchema), ctrl.operationalBranches);

export default router;
