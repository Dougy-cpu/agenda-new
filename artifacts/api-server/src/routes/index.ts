import { Router, type IRouter } from "express";
import healthRouter from "./health";
import agendaRouter from "./agenda";
import storageRouter from "./storage";
import uploadsRouter from "./uploads";

const router: IRouter = Router();

router.use(healthRouter);
router.use(agendaRouter);
router.use(storageRouter);
router.use(uploadsRouter);

export default router;
