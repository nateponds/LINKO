import { Router } from "express";
import { asClientError, readSingletonQueryString } from "../lib/httpErrors.js";
import { loadAdminAnalytics, resolveAnalyticsPeriod } from "../services/adminAnalytics.js";

const router = Router();

// GET /api/admin/analytics?period=7d|30d|90d - platform-wide aggregates for
// the admin analytics panel (issue #78). app.js mounts this router behind
// requireAuth + requireGlobalRole("platform_admin"); platform admins hold no
// business memberships, so no X-Active-Business scoping applies here.
router.get("/analytics", async (req, res, next) => {
  try {
    const period = resolveAnalyticsPeriod(readSingletonQueryString(req.query.period, "period"));
    res.json(await loadAdminAnalytics(period));
  } catch (error) {
    next(asClientError(error));
  }
});

export default router;
