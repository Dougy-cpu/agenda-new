import { Router, type IRouter, type Request, type Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { randomUUID } from "crypto";
import { db, uploadsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router: IRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

/**
 * POST /uploads
 * Accept a multipart image file, compress it with sharp, store in DB.
 * Returns { path: "/api/uploads/<id>" }
 */
router.post("/uploads", upload.single("file"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "No file provided" });
      return;
    }

    const compressed = await sharp(req.file.buffer)
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    const id = randomUUID();
    await db.insert(uploadsTable).values({
      id,
      data: compressed,
      mimeType: "image/webp",
      createdAt: new Date().toISOString(),
    });

    res.json({ path: `/api/uploads/${id}` });
  } catch (error) {
    req.log.error({ err: error }, "Error storing upload");
    res.status(500).json({ error: "Failed to store upload" });
  }
});

/**
 * GET /uploads/:id
 * Serve a stored image from DB.
 */
router.get("/uploads/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const [row] = await db.select().from(uploadsTable).where(eq(uploadsTable.id, id)).limit(1);

    if (!row) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    res.setHeader("Content-Type", row.mimeType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(row.data);
  } catch (error) {
    req.log.error({ err: error }, "Error serving upload");
    res.status(500).json({ error: "Failed to serve upload" });
  }
});

export default router;
