async function checkBatchSmart(sock, numbers) {
  const cleanNumbers = (Array.isArray(numbers) ? numbers : [])
    .map((n) => String(n || '').replace(/[^0-9]/g, '').replace(/^00/, ''))
    .filter(Boolean);

  if (cleanNumbers.length === 0) return [];

  const jids = cleanNumbers.map((num) => `${num}@s.whatsapp.net`);
  let waResults = [];

  try {
    waResults = await sock.onWhatsApp(...jids);
  } catch {
    waResults = [];
  }

  const existsMap = new Map();
  for (const item of waResults || []) {
    const num = String(item?.jid || '').split('@')[0];
    if (num) {
      existsMap.set(num, Boolean(item?.exists));
    }
  }

  return cleanNumbers.map((num) => {
    const registered = existsMap.get(num) === true;
    return {
      number: num,
      registered,
      status: registered ? 'مسجل في واتساب' : 'غير مسجل في واتساب'
    };
  });
}

function formatSmartSummaryText(results, countryName = '') {
  const header = countryName
    ? `*نتائج الفحص الذكي (${countryName})*\n\n`
    : `*نتائج الفحص الذكي للأرقام*\n\n`;

  const lines = results.map((item, idx) => {
    const icon = item.registered ? '✅' : '❌';
    return `${idx + 1}. ${icon} \`+${item.number}\` — *${item.status}*`;
  });

  return header + lines.join('\n');
}

function buildSmartResultKeyboard(results, countryCode = 'YE') {
  const inline_keyboard = results.map((item, idx) => [
    {
      text: `${item.registered ? '✅' : '❌'} +${item.number}`,
      callback_data: `SMART_DETAIL_${idx}`,
      style: item.registered ? 'success' : 'danger'
    }
  ]);

  inline_keyboard.push([
    {
      text: 'استخراج وفحص 4 أرقام جديدة',
      callback_data: `GEN_COUNTRY_${countryCode}`,
      style: 'primary'
    },
    {
      text: 'Main Menu',
      callback_data: 'MAIN_MENU',
      style: 'danger'
    }
  ]);

  return {
    reply_markup: { inline_keyboard }
  };
}

module.exports = {
  checkBatchSmart,
  formatSmartSummaryText,
  buildSmartResultKeyboard
};
