"use strict";

const os = require("os");
const path = require("path");

const VIRTUAL_ADAPTER_RE =
  /vethernet|wsl|hyper-v|virtualbox|vmware|docker|vbox|loopback|tailscale|zerotier|hamachi|nordlynx|wireguard|bluetooth/i;

function isPrivateLanIpv4(address) {
  return (
    address.startsWith("192.168.") ||
    address.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(address)
  );
}

function resolveLocalIps() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, ifaceList] of Object.entries(interfaces)) {
    if (!Array.isArray(ifaceList)) continue;
    const isVirtual = VIRTUAL_ADAPTER_RE.test(name);
    const isWifiOrEth = /wi-?fi|wlan|ethernet|en\d|eth\d/i.test(name);

    for (const iface of ifaceList) {
      if (iface.family !== "IPv4" || iface.internal) continue;
      let score = 0;
      if (!isVirtual) score += 100;
      if (isPrivateLanIpv4(iface.address)) score += 20;
      if (isWifiOrEth) score += 10;
      candidates.push({ address: iface.address, name, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.map((c) => c.address);
}

const localIps = resolveLocalIps();

const appConfig = Object.freeze({
  port: Number(process.env.PORT) || 3000,
  host: "0.0.0.0",
  midiOutPortName: process.env.MIDI_OUT_PORT || "MODIO To DAW",
  midiInPortName: process.env.MIDI_IN_PORT || "MODIO From DAW",
  pin: (process.env.MODIO_PIN || "").trim() || null,
  publicDir: path.join(__dirname, "..", "..", "public"),
  localIp: localIps[0] || "localhost",
  localIps: Object.freeze(localIps),
});

module.exports = appConfig;
