process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = '0';
import './config.js';
import './api.js';
import { createRequire } from "module";
import path, { join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { platform } from 'process';
import * as ws from 'ws';
import { readdirSync, statSync, unlinkSync, existsSync, readFileSync, watch } from 'fs';
import yargs from 'yargs';
import { spawn } from 'child_process';
import lodash from 'lodash';
import chalk from 'chalk';
import syntaxerror from 'syntax-error';
import { tmpdir } from 'os';
import { format } from 'util';
import pino from 'pino';
import { makeWASocket, protoType, serialize } from './lib/simple.js';
import { Low, JSONFile } from 'lowdb';
import store from './lib/store.js';

const { DisconnectReason, useMultiFileAuthState, fetchLatestBaileysVersion } = await import('@adiwajshing/baileys');
const { CONNECTING } = ws;
const { chain } = lodash;
const PORT = process.env.PORT || process.env.SERVER_PORT || 3000;

protoType();
serialize();

global.__filename = function filename(pathURL = import.meta.url, rmPrefix = platform !== 'win32') { return rmPrefix ? /file:\/\/\//.test(pathURL) ? fileURLToPath(pathURL) : pathURL : pathToFileURL(pathURL).toString(); };
global.__dirname = function dirname(pathURL) { return path.dirname(global.__filename(pathURL, true)); };
global.__require = function require(dir = import.meta.url) { return createRequire(dir); };
global.API = (name, path = '/', query = {}, apikeyqueryname) => (name in global.APIs ? global.APIs[name] : name) + path + (query || apikeyqueryname ? '?' + new URLSearchParams(Object.entries({ ...query, ...(apikeyqueryname ? { [apikeyqueryname]: global.APIKeys[name in global.APIs ? global.APIs[name] : name] } : {}) })) : '');

global.timestamp = { start: new Date };
global.videoList = [];
global.videoListXXX = [];
const __dirname = global.__dirname(import.meta.url);

global.opts = new Object(yargs(process.argv.slice(2)).exitProcess(false).parse());
global.prefix = new RegExp('^[' + (opts['prefix'] || '*/i!#$%+£¢€¥^°=¶∆×÷π√✓©®:;?&.\\-.@aA').replace(/[|\\{}()[\]^$+*?.\-\^]/g, '\\$&') + ']');

global.db = new Low(new JSONFile(`${opts._[0] ? opts._[0] + '_' : ''}database.json`));
global.DATABASE = global.db;
global.loadDatabase = async function loadDatabase() {
  if (global.db.READ) return new Promise((resolve) => setInterval(async function () { if (!global.db.READ) { clearInterval(this); resolve(global.db.data == null ? global.loadDatabase() : global.db.data); } }, 1000));
  if (global.db.data !== null) return;
  global.db.READ = true;
  await global.db.read().catch(console.error);
  global.db.READ = null;
  global.db.data = { users: {}, chats: {}, stats: {}, msgs: {}, sticker: {}, settings: {}, ...(global.db.data || {}) };
  global.db.chain = chain(global.db.data);
};
loadDatabase();

global.chatgpt = new Low(new JSONFile(path.join(__dirname, "/db/chatgpt.json")));
global.loadChatgptDB = async function loadChatgptDB() {
  if (global.chatgpt.READ) return new Promise((resolve) => setInterval(async function () { if (!global.chatgpt.READ) { clearInterval(this); resolve(global.chatgpt.data === null ? global.loadChatgptDB() : global.chatgpt.data); } }, 1000));
  if (global.chatgpt.data !== null) return;
  global.chatgpt.READ = true;
  await global.chatgpt.read().catch(console.error);
  global.chatgpt.READ = null;
  global.chatgpt.data = { users: {}, ...(global.chatgpt.data || {}) };
  global.chatgpt.chain = lodash.chain(global.chatgpt.data);
};
loadChatgptDB();

global.authFile = `bobiza`;
const { state, saveCreds } = await useMultiFileAuthState(global.authFile);
const msgRetryCounterMap = () => {};
let { version } = await fetchLatestBaileysVersion();

const pairingCode = true;
const phoneNumber = '967776050874';

const connectionOptions = {
  printQRInTerminal: false,
  patchMessageBeforeSending: (message) => {
    const requiresPatch = !!(message.buttonsMessage || message.templateMessage || message.listMessage);
    if (requiresPatch) { message = { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadataVersion: 2, deviceListMetadata: {} }, ...message } } }; }
    return message;
  },
  getMessage: async (key) => {
    if (store) {
      const msg = await store.loadMessage(key.remoteJid, key.id);
      return msg?.message || undefined;
    }
    return { conversation: "hello, i m BrunoSobrino" };
  },
  msgRetryCounterMap,
  logger: pino({ level: 'silent' }),
  auth: state,
  browser: ['Ubuntu', 'Chrome', '20.0.04'],
  version
};

global.conn = makeWASocket(connectionOptions);
conn.isInit = false;

if (pairingCode && !conn.authState.creds.registered) {
  setTimeout(async () => {
    let code = await conn.requestPairingCode(phoneNumber);
    code = code?.match(/.{1,4}/g)?.join("-") || code;
    console.log(chalk.black(chalk.bgGreen(`🔑 كود الاقتران الخاص بك: `)), chalk.black(chalk.white(code)));
  }, 3000);
}

if (!opts['test'] && global.db) { setInterval(async () => { if (global.db.data) await global.db.write(); }, 30000); }
if (opts['server']) (await import('./server.js')).default(global.conn, PORT);

function clearTmp() {
  const tmp = [tmpdir(), join(__dirname, './tmp')];
  const filename = [];
  tmp.forEach(dirname => { if (existsSync(dirname)) readdirSync(dirname).forEach(file => filename.push(join(dirname, file))); });
  return filename.map(file => { const stats = statSync(file); return (stats.isFile() && (Date.now() - stats.mtimeMs >= 180000)) ? unlinkSync(file) : false; });
}

function purgeSession() {
  if (!existsSync('./bobiza')) return;
  readdirSync('./bobiza').filter(f => f.startsWith('pre-key-')).forEach(f => unlinkSync(`./bobiza/${f}`));
}

async function connectionUpdate(update) {
  const { connection, lastDisconnect, isNewLogin } = update;
  global.stopped = connection;
  if (isNewLogin) conn.isInit = true;
  const code = lastDisconnect?.error?.output?.statusCode || lastDisconnect?.error?.output?.payload?.statusCode;
  if (code && code !== DisconnectReason.loggedOut && conn?.ws.readyState !== CONNECTING) { console.log(await global.reloadHandler(true).catch(console.error)); global.timestamp.connect = new Date; }
  if (global.db.data == null) loadDatabase();
  if (connection == 'open') console.log(chalk.yellow('✅ connected to whatsapp'));
  if (connection == 'close') console.log(chalk.yellow(`🚩 Conexion cerrada, borre ${global.authFile} y vuelva a conectar`));
}

process.on('uncaughtException', console.error);

let isInit = true;
let handler = await import('./handler.js');
global.reloadHandler = async function (restatConn) {
  try { const Handler = await import(`./handler.js?update=${Date.now()}`).catch(console.error); if (Object.keys(Handler || {}).length) handler = Handler; } catch (e) { console.error(e); }
  if (restatConn) { const oldChats = global.conn.chats; try { global.conn.ws.close(); } catch {} conn.ev.removeAllListeners(); global.conn = makeWASocket(connectionOptions, { chats: oldChats }); isInit = true; }
  if (!isInit) {
    conn.ev.off('messages.upsert', conn.handler);
    conn.ev.off('group-participants.update', conn.participantsUpdate);
    conn.ev.off('groups.update', conn.groupsUpdate);
    conn.ev.off('message.delete', conn.onDelete);
    conn.ev.off('call', conn.onCall);
    conn.ev.off('connection.update', conn.connectionUpdate);
    conn.ev.off('creds.update', conn.credsUpdate);
  }
  conn.welcome = '@user*\n مرحبا صديقي في هذه المجموعة';
  conn.bye = '😐😐\n@user\n*الى اللقاء👋🏻*';
  conn.spromote = '@user تمت ترقيته ليصبح أدمن';
  conn.sdemote = '*@user تمت ازالته من الادمينز*';
  conn.sDesc = '*الوصف الجديد:* @desc';
  conn.sSubject = '*الاسم الجديد:* @subject';
  conn.sIcon = '*تم تغيير صورة المجموعة*';
  conn.sRevoke = '*الرابط الجديد:* @revoke';
  conn.handler = handler.handler.bind(global.conn);
  conn.participantsUpdate = handler.participantsUpdate.bind(global.conn);
  conn.groupsUpdate = handler.groupsUpdate.bind(global.conn);
  conn.onDelete = handler.deleteUpdate.bind(global.conn);
  conn.onCall = handler.callUpdate.bind(global.conn);
  conn.connectionUpdate = connectionUpdate.bind(global.conn);
  conn.credsUpdate = saveCreds.bind(global.conn, true);
  conn.ev.on('messages.upsert', conn.handler);
  conn.ev.on('group-participants.update', conn.participantsUpdate);
  conn.ev.on('groups.update', conn.groupsUpdate);
  conn.ev.on('message.delete', conn.onDelete);
  conn.ev.on('call', conn.onCall);
  conn.ev.on('connection.update', conn.connectionUpdate);
  conn.ev.on('creds.update', conn.credsUpdate);
  isInit = false;
  return true;
};

const pluginFolder = global.__dirname(join(__dirname, './plugins'));
const pluginFilter = filename => /\.js$/.test(filename);
global.plugins = {};
async function filesInit() {
  for (let filename of readdirSync(pluginFolder).filter(pluginFilter)) {
    try { let file = global.__filename(join(pluginFolder, filename)); const module = await import(file); global.plugins[filename] = module.default || module; } catch (e) { conn.logger.error(e); delete global.plugins[filename]; }
  }
}
filesInit().then(() => Object.keys(global.plugins)).catch(console.error);

global.reload = async (_ev, filename) => {
  if (pluginFilter(filename)) {
    let dir = global.__filename(join(pluginFolder, filename), true);
    if (filename in global.plugins) {
      if (existsSync(dir)) conn.logger.info(`updated plugin - '${filename}'`);
      else { conn.logger.warn(`deleted plugin - '${filename}'`); return delete global.plugins[filename]; }
    } else conn.logger.info(`new plugin - '${filename}'`);
    let err = syntaxerror(readFileSync(dir), filename, { sourceType: 'module', allowAwaitOutsideFunction: true });
    if (err) conn.logger.error(`syntax error while loading '${filename}'\n${format(err)}`);
    else try { const module = await import(dir + '?update=' + Date.now()); global.plugins[filename] = module.default || module; } catch (e) { conn.logger.error(`error require plugin '${filename}'\n${format(e)}`); }
