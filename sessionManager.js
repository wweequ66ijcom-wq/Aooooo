const fs = require('fs');
const path = require('path');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  DisconnectReason
} = require('@whiskeysockets/baileys');
const { normalizePhoneNumber } = require('./numberGenerator');

class MultiUserSessionManager {
  constructor(sessionsDir, dataDir) {
    this.sessionsDir = sessionsDir;
    this.dataDir = dataDir;
    this.states = new Map();
    this.sockets = new Map();

    fs.mkdirSync(this.sessionsDir, { recursive: true });
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  getUserSessionDir(userId) {
    return path.join(this.sessionsDir, String(userId));
  }

  getUserState(userId) {
    const key = String(userId);
    if (!this.states.has(key)) {
      this.states.set(key, {
        userId: key,
        status: 'disconnected',
        phoneNumber: null,
        lastError: null,
        updatedAt: Date.now()
      });
    }
    return this.states.get(key);
  }

  updateUserState(userId, patch = {}) {
    const current = this.getUserState(userId);
    const next = {
      ...current,
      ...patch,
      updatedAt: Date.now()
    };
    this.states.set(String(userId), next);
    return next;
  }

  getSocket(userId) {
    return this.sockets.get(String(userId)) || null;
  }

  async connectUser(userId, options = {}) {
    const key = String(userId);
    const {
      phoneNumber = null,
      usePairingCode = false,
      onQr = null,
      onConnected = null,
      onStatusChange = null
    } = options;

    const cleanPhone = phoneNumber ? normalizePhoneNumber(phoneNumber) : null;
    const sessionPath = this.getUserSessionDir(key);
    fs.mkdirSync(sessionPath, { recursive: true });

    const existingSock = this.sockets.get(key);
    if (existingSock) {
      try {
        existingSock.end(undefined);
      } catch {}
      this.sockets.delete(key);
    }

    const { state, saveCreds } = await useMultiFileAuthState(sessionPath);
    const { version } = await fetchLatestBaileysVersion();
    const logger = pino({ level: 'silent' });

    this.updateUserState(key, {
      status: 'connecting',
      phoneNumber: cleanPhone || state?.creds?.me?.id?.split(':')[0] || null,
      lastError: null
    });
    if (typeof onStatusChange === 'function') {
      onStatusChange(this.getUserState(key));
    }

    const sock = makeWASocket({
      version,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      logger,
      browser: ['\u{1D474}\u{1D468}\u{1D479}\u{1D471}\u{1D473}\u{1D46C}\u{1D46F}', 'WhatsApp', '1.0.0'],
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false
    });

    this.sockets.set(key, sock);
    sock.ev.on('creds.update', saveCreds);

    let pairingRequested = false;

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr && !usePairingCode && typeof onQr === 'function') {
        await onQr({ type: 'qr', qr });
      }

      if (
        usePairingCode &&
        cleanPhone &&
        !pairingRequested &&
        !sock.authState?.creds?.registered &&
        (connection === 'connecting' || Boolean(qr))
      ) {
        pairingRequested = true;
        try {
          await new Promise((r) => setTimeout(r, 1200));
          const rawCode = await sock.requestPairingCode(cleanPhone);
          const formattedCode = rawCode
            ? rawCode.match(/.{1,4}/g)?.join('-') || rawCode
            : null;

          this.updateUserState(key, {
            status: 'pairing',
            phoneNumber: cleanPhone
          });

          if (typeof onQr === 'function' && rawCode) {
            await onQr({
              type: 'pairing',
              pairingCode: rawCode,
              formattedCode,
              phoneNumber: cleanPhone
            });
          }
        } catch (err) {
          this.updateUserState(key, {
            status: 'error',
            lastError: err?.message || 'Failed to request pairing code'
          });
        }
      }

      if (connection === 'open') {
        const connectedNum =
          sock.user?.id?.split(':')[0] || cleanPhone || null;

        const nextState = this.updateUserState(key, {
          status: 'connected',
          phoneNumber: connectedNum,
          lastError: null
        });

        if (typeof onStatusChange === 'function') {
          onStatusChange(nextState);
        }
        if (typeof onConnected === 'function') {
          await onConnected(nextState);
        }
      }

      if (connection === 'close') {
        this.sockets.delete(key);
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        if (loggedOut) {
          fs.rmSync(sessionPath, { recursive: true, force: true });
          const nextState = this.updateUserState(key, {
            status: 'disconnected',
            phoneNumber: null,
            lastError: 'Logged out'
          });
          if (typeof onStatusChange === 'function') {
            onStatusChange(nextState);
          }
        } else {
          const nextState = this.updateUserState(key, {
            status: 'disconnected',
            lastError: lastDisconnect?.error?.message || 'Connection closed'
          });
          if (typeof onStatusChange === 'function') {
            onStatusChange(nextState);
          }
        }
      }
    });

    return sock;
  }

  async disconnectUser(userId, clearSession = true) {
    const key = String(userId);
    const sock = this.sockets.get(key);
    if (sock) {
      try {
        await sock.logout();
      } catch {
        try {
          sock.end(undefined);
        } catch {}
      }
      this.sockets.delete(key);
    }

    if (clearSession) {
      const sessionPath = this.getUserSessionDir(key);
      fs.rmSync(sessionPath, { recursive: true, force: true });
    }

    return this.updateUserState(key, {
      status: 'disconnected',
      phoneNumber: null,
      lastError: null
    });
  }
}

module.exports = {
  MultiUserSessionManager
};
