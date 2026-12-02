const path = require('path');
const { MultiUserSessionManager } = require('./sessionManager');

const sessionsDir = path.resolve(process.env.SESSIONS_DIR || './sessions');
const dataDir = path.resolve(process.env.DATA_DIR || './data');

const manager = new MultiUserSessionManager(sessionsDir, dataDir);

function getSession(userId) {
  return manager.getUserState(userId);
}

async function startWhatsAppSession(userId, options = {}) {
  return manager.connectUser(userId, options);
}

async function stopWhatsAppSession(userId, clearSession = true) {
  return manager.disconnectUser(userId, clearSession);
}

module.exports = {
  manager,
  getSession,
  startWhatsAppSession,
  stopWhatsAppSession
};
