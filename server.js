"use strict";

const fs = require("fs");
const path = require("path");
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envPath);
  } catch (err) {
    console.warn(`[Env Warning] Failed to load .env: ${err.message}`);
  }
}

const http = require("http");
const express = require("express");
const WebSocket = require("ws");

const appConfig = require("./src/config/appConfig");
const MidiHardwareModel = require("./src/models/MidiHardwareModel");
const SocketBridgeController = require("./src/controllers/SocketBridgeController");
const { AiArrangerService } = require("./src/services/AiArrangerService");

function bootstrap() {
  const app = express();
  const httpServer = http.createServer(app);
  const wss = new WebSocket.Server({ server: httpServer });
  const aiArranger = new AiArrangerService();

  app.use(express.json({ limit: "15mb" }));
  app.use(express.static(appConfig.publicDir));
  app.get("/api/pairing-info", (_req, res) => {
    res.json({
      url: `http://${appConfig.localIp}:${appConfig.port}`,
      urls: appConfig.localIps.map((ip) => `http://${ip}:${appConfig.port}`),
      pinRequired: Boolean(appConfig.pin),
      aiConfigured: aiArranger.isConfigured(),
    });
  });

  app.post("/api/ai-arrange", async (req, res) => {
    try {
      const result = await aiArranger.arrange(req.body || {});
      res.json(result);
    } catch (err) {
      const status = err.statusCode || 500;
      console.error(`[AI Arranger Error ${status}]`, err.message);
      res.status(status).json({
        error: err.message || "AI Arranger request failed.",
      });
    }
  });

  const midiModel = new MidiHardwareModel(
    appConfig.midiOutPortName,
    appConfig.midiInPortName,
  );
  midiModel.initialize();

  const bridgeController = new SocketBridgeController(wss, midiModel, {
    pin: appConfig.pin,
  });
  bridgeController.initialize();

  httpServer.listen(appConfig.port, appConfig.host, () => {
    console.log("==================================================");
    console.log(" Wi-Fi MIDI Controller Server Running");
    console.log(
      ` Open on tablet/phone: http://${appConfig.localIp}:${appConfig.port}`,
    );
    if (appConfig.localIps.length > 1) {
      appConfig.localIps.slice(1).forEach((ip) => {
        console.log(` Alternate LAN URL:    http://${ip}:${appConfig.port}`);
      });
    }
    if (appConfig.pin) {
      console.log(` LAN Pairing PIN:      ${appConfig.pin}`);
    }
    console.log("==================================================");
  });

  const shutdown = () => {
    midiModel.close();
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap();
