import { Router, type IRouter } from "express";
import healthRouter from "./health";
import agendaRouter from "./agenda";

const router: IRouter = Router();

router.use(healthRouter);
router.use(agendaRouter);

export default router;
