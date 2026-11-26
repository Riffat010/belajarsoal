import express from 'express';
import path from 'path';
import app from './api/index.js';

// Vite middleware untuk development dan static serving untuk production non-Vercel
async function startServer() {
    const PORT = 3000;

    if (process.env.NODE_ENV !== "production") {
        const { createServer: createViteServer } = await import("vite");
        const viteServer = await createViteServer({
            server: { middlewareMode: true },
            appType: "spa",
        });
        app.use(viteServer.middlewares);
    } else {
        const distPath = path.join(process.cwd(), 'dist');
        app.use(express.static(distPath));
        app.get('*all', (_req, res) => {
            res.sendFile(path.join(distPath, 'index.html'));
        });
    }

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

if (!process.env.VERCEL) {
    startServer().catch((err) => {
        console.error("Failed to start server:", err);
    });
}

export default app;
export { app };
