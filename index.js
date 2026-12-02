require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Telegraf, Markup } = require('telegraf');
const {
  manager,
  getSession,
  startWhatsAppSession,
  stopWhatsAppSession
} = require('./waAdapter');
const {
  COUNTRY_PROFILES,
  normalizePhoneNumber,
  generateBatchNumbers
} = require('./numberGenerator');
const {
  checkBatchSmart,
  formatSmartSummaryText,
  buildSmartResultKeyboard
} = require('./smartChecker');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('BOT_TOKEN is missing in .env');
  process.exit(1);
}

const PAIRING_BANNER_IMAGE = process.env.PAIRING_BANNER_IMAGE || '';
const bot = new Telegraf(BOT_TOKEN);
const pendingActions = new Map();
const lastBatchResults = new Map();

const PROMPT_SEND_NUMBER =
  '📲 أرسل رقم واتساب مع رمز الدولة:\nمثال: +9677XXXXXXXX أو 9677XXXXXXXX';

function getBannerSource() {
  if (!PAIRING_BANNER_IMAGE) return null;
  if (/^https?:\/\//i.test(PAIRING_BANNER_IMAGE)) {
    return PAIRING_BANNER_IMAGE;
  }
  const resolved = path.resolve(PAIRING_BANNER_IMAGE);
  if (fs.existsSync(resolved)) {
    return { source: resolved };
  }
  return null;
}

function buildMainMenu(userId) {
  const session = getSession(userId);
  const connected = session.status === 'connected';

  return Markup.inlineKeyboard([
    [
      Markup.button.callback(
        connected ? `متصل: +${session.phoneNumber || ''}` : 'ربط حساب واتساب',
        connected ? 'SESSION_STATUS' : 'PAIR_PHONE'
      )
    ],
    [
      Markup.button.callback('فحص أرقام محددة', 'CHECK_MANUAL'),
      Markup.button.callback('توليد وفحص 4 أرقام', 'PICK_COUNTRY')
    ],
    [
      Markup.button.callback('حالة الجلسة', 'SESSION_STATUS'),
      Markup.button.callback('قطع الاتصال', 'LOGOUT_WA')
    ]
  ]);
}

async function sendPairingCodeWithBackdrop(ctx, cleanPhone, displayCode) {
  const banner = getBannerSource();
  const caption =
    `*رمز الربط الخاص بحسابك*\n\n` +
    `• الرقم: \`+${cleanPhone}\`\n` +
    `• الرمز: \`${displayCode}\`\n\n` +
    `افتح واتساب -> الأجهزة المرتبطة -> ربط جهاز -> الربط برقم الهاتف وأدخل الرمز.`;

  if (banner) {
    await ctx.replyWithPhoto(banner, {
      caption,
      parse_mode: 'Markdown'
    });
  } else {
    await ctx.reply(caption, {
      parse_mode: 'Markdown'
    });
  }
}

async function sendConnectedWithBackdrop(ctx, userId, phoneNumber) {
  const banner = getBannerSource();
  const menu = buildMainMenu(userId);
  const caption =
    `*تم ربط حساب واتساب بنجاح*\n\n` +
    `• الحساب المتصل: \`+${phoneNumber}\`\n` +
    `• الجلسة جاهزة للفحص السريع.`;

  if (banner) {
    await ctx.replyWithPhoto(banner, {
      caption,
      parse_mode: 'Markdown',
      ...menu
    });
  } else {
    await ctx.reply(caption, {
      parse_mode: 'Markdown',
      ...menu
    });
  }
}

async function startUniversalPairingFlow(ctx, userId, rawPhone) {
  const cleanPhone = normalizePhoneNumber(rawPhone);
  if (!cleanPhone || cleanPhone.length < 7) {
    await ctx.reply(PROMPT_SEND_NUMBER);
    return;
  }

  await ctx.reply(`جاري تجهيز رمز الربط للرقم \`+${cleanPhone}\`...`, {
    parse_mode: 'Markdown'
  });

  await startWhatsAppSession(userId, {
    phoneNumber: cleanPhone,
    usePairingCode: true,
    onQr: async (payload) => {
      if (payload?.type === 'pairing' && payload?.pairingCode) {
        const displayCode = payload.formattedCode || payload.pairingCode;
        await sendPairingCodeWithBackdrop(ctx, cleanPhone, displayCode);
      }
    },
    onConnected: async (state) => {
      const linkedPhone = state?.phoneNumber || cleanPhone;
      await sendConnectedWithBackdrop(ctx, userId, linkedPhone);
    }
  });
}

async function runBatchCheckForUser(ctx, userId, numbers, countryCode = 'YE') {
  const sock = manager.getSocket(userId);
  const session = getSession(userId);

  if (!sock || session.status !== 'connected') {
    await ctx.reply(
      'يجب ربط حساب واتساب أولاً قبل بدء الفحص.',
      buildMainMenu(userId)
    );
    return;
  }

  const results = await checkBatchSmart(sock, numbers);
  lastBatchResults.set(String(userId), results);

  const countryName = COUNTRY_PROFILES[countryCode]?.name || '';
  const summaryText = formatSmartSummaryText(results, countryName);
  const keyboard = buildSmartResultKeyboard(results, countryCode);

  await ctx.reply(summaryText, {
    parse_mode: 'Markdown',
    ...keyboard
  });
}

bot.start(async (ctx) => {
  const userId = ctx.from.id;
  await ctx.reply(
    '*بوت فحص أرقام واتساب*',
    {
      parse_mode: 'Markdown',
      ...buildMainMenu(userId)
    }
  );
});

bot.action('MAIN_MENU', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  pendingActions.delete(String(userId));
  await ctx.editMessageText('*القائمة الرئيسية*', {
    parse_mode: 'Markdown',
    ...buildMainMenu(userId)
  }).catch(async () => {
    await ctx.reply('*القائمة الرئيسية*', {
      parse_mode: 'Markdown',
      ...buildMainMenu(userId)
    });
  });
});

bot.action('PAIR_PHONE', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  pendingActions.set(String(userId), { type: 'PAIR_PHONE' });
  await ctx.reply(PROMPT_SEND_NUMBER);
});

bot.action('CHECK_MANUAL', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  pendingActions.set(String(userId), { type: 'CHECK_MANUAL' });
  await ctx.reply(
    'أرسل الأرقام المراد فحصها (رقم في كل سطر أو مفصولة بمسافة/فاصلة):'
  );
});

bot.action('PICK_COUNTRY', async (ctx) => {
  await ctx.answerCbQuery();
  const buttons = Object.values(COUNTRY_PROFILES).map((c) => [
    Markup.button.callback(`${c.name} (+${c.dialCode})`, `GEN_COUNTRY_${c.code}`)
  ]);
  buttons.push([Markup.button.callback('Main Menu', 'MAIN_MENU')]);

  await ctx.reply('اختر الدولة لتوليد وفحص 4 أرقام:', Markup.inlineKeyboard(buttons));
});

bot.action(/^GEN_COUNTRY_(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  const countryCode = ctx.match[1];
  const batch = generateBatchNumbers(countryCode, 4);
  await runBatchCheckForUser(ctx, userId, batch, countryCode);
});

bot.action(/^SMART_DETAIL_(\d+)$/, async (ctx) => {
  const userId = ctx.from.id;
  const idx = Number(ctx.match[1]);
  const list = lastBatchResults.get(String(userId)) || [];
  const item = list[idx];
  if (!item) {
    await ctx.answerCbQuery('لا توجد تفاصيل متاحة', { show_alert: false });
    return;
  }
  await ctx.answerCbQuery(`+${item.number}: ${item.status}`, { show_alert: true });
});

bot.action('SESSION_STATUS', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  const session = getSession(userId);
  await ctx.reply(
    `*حالة الجلسة:* \`${session.status}\`\n*الرقم:* \`${session.phoneNumber || 'غير متصل'}\``,
    {
      parse_mode: 'Markdown',
      ...buildMainMenu(userId)
    }
  );
});

bot.action('LOGOUT_WA', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from.id;
  await stopWhatsAppSession(userId, true);
  await ctx.reply('تم قطع الاتصال وحذف الجلسة بنجاح.', buildMainMenu(userId));
});

bot.on('text', async (ctx) => {
  const userId = ctx.from.id;
  const text = (ctx.message?.text || '').trim();
  const action = pendingActions.get(String(userId));

  if (action?.type === 'PAIR_PHONE') {
    pendingActions.delete(String(userId));
    await startUniversalPairingFlow(ctx, userId, text);
    return;
  }

  if (action?.type === 'CHECK_MANUAL') {
    pendingActions.delete(String(userId));
    const rawItems = text.split(/[\s,;\n]+/).filter(Boolean);
    const cleaned = rawItems.map(normalizePhoneNumber).filter((n) => n.length >= 7);
    if (cleaned.length === 0) {
      await ctx.reply('لم يتم العثور على أرقام صالحة للفحص.');
      return;
    }
    await runBatchCheckForUser(ctx, userId, cleaned.slice(0, 20));
  }
});

bot.launch().then(() => {
  console.log('WA Unified Checker Bot is running...');
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
