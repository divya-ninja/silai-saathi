/*
 * Silai Saathi — Hinglish order parser.
 * Turns what a tailor says ("Riya ka blue suit, chest 36, waist 30, Friday tak")
 * into a structured order. Works on text from Wispr Flow, the Wispr Flow API
 * or the browser's speech recognition. Runs in the browser and in Node (tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SilaiParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Script normalisation: Devanagari -> Roman Hinglish
  // ---------------------------------------------------------------------------
  const DEVA_WORDS = {
    'हाँ': 'haan', 'हां': 'haan', 'हा': 'haan', 'जी': 'ji', 'नहीं': 'nahi', 'नही': 'nahi', 'ना': 'na',
    'सही': 'sahi', 'ठीक': 'theek', 'गलत': 'galat', 'ग़लत': 'galat', 'रुको': 'ruko', 'कैंसल': 'cancel', 'कैंसिल': 'cancel',
    'का': 'ka', 'की': 'ki', 'के': 'ke', 'ने': 'ne', 'को': 'ko', 'से': 'se', 'है': 'hai', 'हैं': 'hain', 'था': 'tha', 'थी': 'thi', 'थे': 'the',
    'और': 'aur', 'तक': 'tak', 'में': 'mein', 'कल': 'kal', 'आज': 'aaj', 'परसों': 'parson', 'हफ्ते': 'hafte', 'हफ़्ते': 'hafte', 'दिन': 'din',
    'क्या': 'kya', 'किन': 'kin', 'कौन': 'kaun', 'कितने': 'kitne', 'कब': 'kab', 'बताओ': 'batao', 'बताइए': 'batao', 'बताना': 'batao',
    'बनाना': 'banana', 'बनानी': 'banani', 'करना': 'karna', 'कर': 'kar', 'देना': 'dena', 'दो': 'do', 'दिया': 'diya', 'दिए': 'diye', 'दिये': 'diye',
    'तैयार': 'taiyar', 'बन': 'ban', 'गया': 'gaya', 'गई': 'gayi', 'गयी': 'gayi', 'हो': 'ho', 'ले': 'le', 'जमा': 'jama',
    'नाप': 'naap', 'माप': 'naap', 'मेजरमेंट': 'measurement', 'मेजरमेंट्स': 'measurements', 'पिछला': 'pichla', 'पिछले': 'pichle', 'लास्ट': 'last',
    'छाती': 'chest', 'सीना': 'chest', 'कमर': 'kamar', 'बाजू': 'bazu', 'आस्तीन': 'aasteen', 'गला': 'gala', 'लंबाई': 'lambai', 'लम्बाई': 'lambai',
    'कंधा': 'kandha', 'मोहरी': 'mohri', 'जांघ': 'jangh', 'कलाई': 'kalai',
    'चेस्ट': 'chest', 'वेस्ट': 'waist', 'स्लीव': 'sleeve', 'स्लीव्स': 'sleeves', 'नेक': 'neck', 'लेंथ': 'length', 'शोल्डर': 'shoulder', 'हिप': 'hip',
    'इंच': 'inch', 'इंचेस': 'inches', 'सेंटीमीटर': 'cm',
    'सूट': 'suit', 'कुर्ता': 'kurta', 'कुर्ती': 'kurti', 'ब्लाउज': 'blouse', 'ब्लाउज़': 'blouse', 'शर्ट': 'shirt', 'पैंट': 'pant', 'लहंगा': 'lehenga',
    'सलवार': 'salwar', 'पजामा': 'pajama', 'शेरवानी': 'sherwani', 'कोट': 'coat', 'फ्रॉक': 'frock', 'ड्रेस': 'dress',
    'नीला': 'neela', 'नीली': 'neela', 'लाल': 'laal', 'हरा': 'hara', 'हरी': 'hara', 'पीला': 'peela', 'पीली': 'peela', 'काला': 'kaala', 'काली': 'kaala',
    'सफेद': 'safed', 'सफ़ेद': 'safed', 'गुलाबी': 'gulabi', 'ब्लू': 'blue', 'रेड': 'red', 'ग्रीन': 'green', 'ब्लैक': 'black', 'व्हाइट': 'white', 'पिंक': 'pink',
    'राउंड': 'round', 'वी': 'v', 'बोट': 'boat', 'कॉलर': 'collar', 'फुल': 'full', 'हाफ': 'half', 'स्लीवलेस': 'sleeveless', 'अस्तर': 'astar',
    'रेडी': 'ready', 'ऑर्डर': 'order', 'आर्डर': 'order', 'डिलीवरी': 'delivery', 'डिलीवर': 'deliver', 'एडवांस': 'advance', 'टोटल': 'total',
    'रुपये': 'rupaye', 'रुपए': 'rupaye', 'रुपया': 'rupaye', 'साढ़े': 'saadhe', 'साढे': 'saadhe', 'सवा': 'sava', 'पौने': 'paune', 'डेढ़': 'dedh', 'ढाई': 'dhai',
    'सोमवार': 'somvar', 'मंगलवार': 'mangalvar', 'बुधवार': 'budhvar', 'गुरुवार': 'guruvar', 'शुक्रवार': 'shukravar', 'शनिवार': 'shanivar', 'रविवार': 'ravivar',
    'मंडे': 'monday', 'ट्यूसडे': 'tuesday', 'वेडनेसडे': 'wednesday', 'थर्सडे': 'thursday', 'फ्राइडे': 'friday', 'सैटरडे': 'saturday', 'संडे': 'sunday',
    'नंबर': 'number', 'ग्राहक': 'grahak', 'नाम': 'naam', 'कस्टमर': 'customer', 'वापस': 'wapas', 'पहले': 'pehle', 'वाला': 'wala'
  };

  // Rough Devanagari -> Latin transliteration for words not in the list (mostly names).
  const DV_CONS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
    'ष': 'sh', 'स': 's', 'ह': 'h', 'ज़': 'z', 'फ़': 'f', 'ड़': 'd', 'ढ़': 'dh', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g'
  };
  const DV_VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri' };
  const DV_MATRA = { 'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ॅ': 'e' };

  function transliterate(word) {
    const chars = Array.from(word.normalize('NFC'));
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      let c = chars[i];
      if (chars[i + 1] === '़') { c += '़'; i++; }
      if (DV_CONS[c] !== undefined) {
        out += DV_CONS[c];
        const next = chars[i + 1];
        if (next === '्') { i++; continue; }
        if (DV_MATRA[next] !== undefined) { out += DV_MATRA[next]; i++; continue; }
        const isLast = i === chars.length - 1 || /[ंँः]/.test(next || '') && i + 1 === chars.length - 1;
        if (!isLast) out += 'a';
      } else if (DV_VOWELS[c] !== undefined) out += DV_VOWELS[c];
      else if (c === 'ं' || c === 'ँ') out += 'n';
      else if (c === 'ः') out += 'h';
      else if (/[०-९]/.test(c)) out += String('०१२३४५६७८९'.indexOf(c));
      else if (!/[ऀ-ॿ]/.test(c)) out += c;
    }
    return out;
  }

  function romanise(text) {
    if (!/[ऀ-ॿ]/.test(text)) return text;
    return text.replace(/[ऀ-ॿ]+/g, (w) => DEVA_WORDS[w] || transliterate(w));
  }

  // ---------------------------------------------------------------------------
  // 2. Numbers: Hindi / English words -> digits, fractions (saadhe 22 = 22.5)
  // ---------------------------------------------------------------------------
  const HINDI_NUM_RAW = {
    11: 'gyarah gyara igyarah', 12: 'barah bara baarah baara', 13: 'terah tera', 14: 'chaudah chauda chodah choda',
    15: 'pandrah pandra pondra', 16: 'solah sola', 17: 'satrah satra sattrah', 18: 'atharah athara attharah atthara',
    19: 'unnis unees unnees unis', 20: 'bees', 21: 'ikkis ikkees', 22: 'baais bais baees baayis', 23: 'teis teiis teyis',
    24: 'chaubis chaubees chobis', 25: 'pachis pachchis pachees pacchis', 26: 'chhabbis chabbis chhabees chabbees',
    27: 'sattais sattaees sataees', 28: 'atthais athais atthaees athaees', 29: 'untees untis unatees', 30: 'tees tis',
    31: 'ikattis iktees ikatees iktis', 32: 'battis battees batees', 33: 'taintis tetis taintees tentis',
    34: 'chautis chauntis chautees chontis', 35: 'paintis paintees pentis', 36: 'chhattis chattis chhattees chattees chhatis',
    37: 'saintis saintees sentis', 38: 'adtis artis adtees artees', 39: 'untalis untaalis unchalis', 40: 'chalis chaalis chalees',
    41: 'iktalis iktaalis', 42: 'bayalis bayaalis byalis', 43: 'taintalis tetalis taintaalis', 44: 'chavalis chauvalis chawalis chummalis',
    45: 'paintalis pentalis paintaalis', 46: 'chhiyalis chiyalis chhiyaalis', 47: 'saintalis sentalis', 48: 'adtalis artalis adtaalis',
    49: 'unchas unchaas', 50: 'pachas pachaas', 51: 'ikyavan ikyawan', 52: 'bavan baavan', 53: 'tirpan tirepan',
    54: 'chauvan chauwan', 55: 'pachpan', 56: 'chhappan chappan', 57: 'sattavan sattawan', 58: 'atthavan athawan', 59: 'unsath unsaath'
  };
  const HINDI_NUM = {};
  Object.keys(HINDI_NUM_RAW).forEach((n) => HINDI_NUM_RAW[n].split(' ').forEach((w) => { HINDI_NUM[w] = Number(n); }));
  // 1–10 only convert in a numeric context ("do" is also "give", "saat" is also "seven/with").
  const SMALL_NUM = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10 };
  const EN_ONES = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const EN_TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
  const FRACTION_PREFIX = { saadhe: 0.5, sadhe: 0.5, saade: 0.5, sade: 0.5, saddhe: 0.5, sava: 0.25, sawa: 0.25, paune: -0.25, pone: -0.25 };
  const NUMERIC_CONTEXT_NEXT = /^(inch|inches|in|cm|din|days?|hafte|weeks?|tarikh|tareekh|sau|hundred|hazaar|hazar|thousand)$/;

  function numberize(s) {
    const t = s.split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < t.length; i++) {
      const w = t[i];
      const next = t[i + 1] || '';
      const prev = out[out.length - 1] || '';
      if (HINDI_NUM[w] !== undefined) { out.push(String(HINDI_NUM[w])); continue; }
      if (EN_TENS[w] !== undefined) {
        if (EN_ONES[next] !== undefined) { out.push(String(EN_TENS[w] + EN_ONES[next])); i++; } else out.push(String(EN_TENS[w]));
        continue;
      }
      if (EN_TEENS[w] !== undefined) { out.push(String(EN_TEENS[w])); continue; }
      const inNumCtx = FRACTION_PREFIX[prev] !== undefined || NUMERIC_CONTEXT_NEXT.test(next);
      if (SMALL_NUM[w] !== undefined && inNumCtx) { out.push(String(SMALL_NUM[w])); continue; }
      if (EN_ONES[w] !== undefined && inNumCtx) { out.push(String(EN_ONES[w])); continue; }
      if (w === 'dedh' || w === 'derh') { out.push('1.5'); continue; }
      if (w === 'dhai' || w === 'dhaai' || w === 'adhai') { out.push('2.5'); continue; }
      out.push(w);
    }
    // Fractions and decimals.
    const res = [];
    for (let i = 0; i < out.length; i++) {
      const w = out[i];
      const n1 = out[i + 1];
      if (FRACTION_PREFIX[w] !== undefined && isNum(n1)) { res.push(fmtNum(Number(n1) + FRACTION_PREFIX[w])); i++; continue; }
      if (isNum(w) && (n1 === 'point' || n1 === 'dot') && /^\d+$/.test(out[i + 2] || '')) { res.push(w + '.' + out[i + 2]); i += 2; continue; }
      if (isNum(w) && (n1 === 'aur' || n1 === 'and') && (out[i + 2] === 'aadha' || out[i + 2] === 'adha' || out[i + 2] === 'half')) { res.push(fmtNum(Number(w) + 0.5)); i += 2; continue; }
      if (isNum(w) && n1 === 'and' && out[i + 2] === 'a' && out[i + 3] === 'half') { res.push(fmtNum(Number(w) + 0.5)); i += 3; continue; }
      if (isNum(w) && (n1 === 'sau' || n1 === 'hundred')) { res.push(fmtNum(Number(w) * 100)); i++; continue; }
      if (isNum(w) && (n1 === 'hazaar' || n1 === 'hazar' || n1 === 'thousand')) { res.push(fmtNum(Number(w) * 1000)); i++; continue; }
      if (isNum(w) && n1 === 'sadhe') { res.push(fmtNum(Number(w) + 0.5)); i++; continue; }
      res.push(w);
    }
    return res.join(' ');
  }
  function isNum(w) { return typeof w === 'string' && /^\d+(\.\d+)?$/.test(w); }
  function fmtNum(n) { return String(Math.round(n * 100) / 100); }

  function normalize(text) {
    let s = romanise(String(text || ''));
    s = s.toLowerCase()
      .replace(/[‘’“”"]/g, ' ')
      .replace(/₹\s*/g, ' rs ')
      .replace(/(\d),(\d{3})/g, '$1$2')
      .replace(/(\d)\s*½/g, '$1.5')
      .replace(/(\d)(inches|inch|in|cm|rs|din)\b/g, '$1 $2')
      .replace(/\b(rs)\.?(\d)/g, '$1 $2')
      .replace(/([a-z])[-:=]+(\d)/g, '$1 $2')
      .replace(/([a-z])-([a-z])/g, '$1 $2')
      .replace(/[,;!?।|]+/g, ' , ')
      .replace(/\.(?!\d)/g, ' , ')
      .replace(/\s+/g, ' ')
      .trim();
    return numberize(s);
  }

  // ---------------------------------------------------------------------------
  // 3. Vocabulary
  // ---------------------------------------------------------------------------
  const FIELDS = [
    { key: 'chest', label: 'Chest', hi: 'Chest', syn: ['chest', 'chhati', 'chhaati', 'chaati', 'chati', 'seena', 'sina', 'bust'], range: [20, 60] },
    { key: 'waist', label: 'Waist', hi: 'Kamar', syn: ['waist', 'kamar', 'kamr', 'west'], range: [18, 60] },
    { key: 'hip', label: 'Hip', hi: 'Hip', syn: ['hips', 'hip', 'seat', 'kulha', 'kulhe'], range: [20, 66] },
    { key: 'shoulder', label: 'Shoulder', hi: 'Shoulder', syn: ['shoulders', 'shoulder', 'kandha', 'kandhe', 'teera', 'tira'], range: [10, 24] },
    { key: 'sleeve', label: 'Sleeve', hi: 'Bazu', syn: ['sleeves', 'sleeve', 'bazu', 'baju', 'baaju', 'bazoo', 'aasteen', 'aastin', 'asteen', 'astin'], range: [4, 32] },
    { key: 'length', label: 'Length', hi: 'Lambai', syn: ['length', 'lambai', 'lambaai', 'lenght', 'lambi'], range: [10, 60] },
    { key: 'neck', label: 'Neck', hi: 'Gala', syn: ['neck', 'gala', 'gale', 'galaa'], range: [10, 24] },
    { key: 'armhole', label: 'Armhole', hi: 'Armhole', syn: ['armhole', 'arm hole', 'mudda'], range: [10, 30] },
    { key: 'thigh', label: 'Thigh', hi: 'Jangh', syn: ['thigh', 'jangh', 'jaangh', 'janghi'], range: [12, 40] },
    { key: 'bottom', label: 'Mohri', hi: 'Mohri', syn: ['mohri', 'mori', 'moori', 'bottom', 'paicha', 'pauncha', 'poncha'], range: [5, 26] },
    { key: 'wrist', label: 'Wrist', hi: 'Kalai', syn: ['wrist', 'kalai', 'kalaai', 'cuff'], range: [4, 14] }
  ];
  const FIELD_BY_KEY = {};
  FIELDS.forEach((f) => { FIELD_BY_KEY[f.key] = f; });

  const GARMENTS = [
    ['salwar suit', 'Salwar suit'], ['salwar kameez', 'Salwar kameez'], ['saree blouse', 'Saree blouse'], ['sari blouse', 'Saree blouse'],
    ['nehru jacket', 'Nehru jacket'], ['modi jacket', 'Nehru jacket'], ['kurta pajama', 'Kurta pajama'], ['kurta pyjama', 'Kurta pajama'],
    ['lehenga choli', 'Lehenga choli'], ['sherwani', 'Sherwani'], ['anarkali', 'Anarkali'], ['lehenga', 'Lehenga'], ['lehnga', 'Lehenga'],
    ['kurti', 'Kurti'], ['kurta', 'Kurta'], ['blouse', 'Blouse'], ['shirts', 'Shirt'], ['shirt', 'Shirt'], ['pants', 'Pant'], ['pant', 'Pant'],
    ['trousers', 'Trouser'], ['trouser', 'Trouser'], ['pajama', 'Pajama'], ['pyjama', 'Pajama'], ['salwar', 'Salwar'], ['churidar', 'Churidar'],
    ['palazzo', 'Palazzo'], ['suits', 'Suit'], ['suit', 'Suit'], ['coat', 'Coat'], ['blazer', 'Blazer'], ['jacket', 'Jacket'],
    ['waistcoat', 'Waistcoat'], ['frock', 'Frock'], ['dress', 'Dress'], ['gown', 'Gown'], ['skirt', 'Skirt'], ['petticoat', 'Petticoat'],
    ['choli', 'Choli'], ['kameez', 'Kameez'], ['jeans', 'Jeans']
  ];
  const FEMININE_GARMENTS = ['Shirt', 'Kurti', 'Pant', 'Trouser', 'Salwar', 'Churidar', 'Choli', 'Frock', 'Dress', 'Skirt', 'Jacket',
    'Nehru jacket', 'Sherwani', 'Petticoat', 'Kameez', 'Jeans', 'Palazzo', 'Waistcoat'];

  const COLORS = [
    ['sky blue', 'Sky blue'], ['aasmani', 'Sky blue'], ['asmani', 'Sky blue'], ['navy blue', 'Navy blue'], ['rani pink', 'Rani pink'],
    ['neela', 'Blue'], ['nila', 'Blue'], ['neeli', 'Blue'], ['blue', 'Blue'], ['laal', 'Red'], ['lal', 'Red'], ['red', 'Red'],
    ['hara', 'Green'], ['hari', 'Green'], ['green', 'Green'], ['peela', 'Yellow'], ['pila', 'Yellow'], ['peeli', 'Yellow'], ['yellow', 'Yellow'],
    ['kaala', 'Black'], ['kala', 'Black'], ['kaali', 'Black'], ['black', 'Black'], ['safed', 'White'], ['safaid', 'White'], ['white', 'White'],
    ['gulabi', 'Pink'], ['pink', 'Pink'], ['narangi', 'Orange'], ['orange', 'Orange'], ['baingani', 'Purple'], ['jamuni', 'Purple'],
    ['purple', 'Purple'], ['maroon', 'Maroon'], ['navy', 'Navy blue'], ['cream', 'Cream'], ['golden', 'Golden'], ['silver', 'Silver'],
    ['grey', 'Grey'], ['gray', 'Grey'], ['bhura', 'Brown'], ['brown', 'Brown'], ['beige', 'Beige'], ['peach', 'Peach'], ['magenta', 'Magenta'],
    ['mustard', 'Mustard']
  ];
  const FABRICS = ['cotton', 'silk', 'linen', 'georgette', 'chiffon', 'rayon', 'denim', 'velvet', 'khadi', 'net', 'crepe', 'satin',
    'chanderi', 'banarasi', 'wool', 'woollen', 'polyester', 'organza', 'muslin', 'tussar'];

  const NOTE_KEYWORDS = [
    [/\b(astar|lining)\b/, 'Lining (astar)'], [/\bpiping\b/, 'Piping'], [/\b(zip|zipper|chain)\b/, 'Zip'],
    [/\bbuttons?\b/, 'Buttons'], [/\b(pockets?|jeb)\b/, 'Pocket'], [/\b(fall pico|pico)\b/, 'Fall-pico'],
    [/\b(padding|padded)\b/, 'Padded'], [/\b(dori|tassels?|latkan)\b/, 'Dori / latkan'], [/\b(lace|gota|gotta)\b/, 'Lace / gota'],
    [/\b(embroidery|kadhai|kadhaai)\b/, 'Embroidery'], [/\b(loose|dheela|dheeli)\b/, 'Loose fit'], [/\b(slim fit|fitting|tight)\b/, 'Fitted'],
    [/\b(slit|chaak|chak)\b/, 'Side slit'], [/\bback open\b/, 'Back open'], [/\bpleats?\b/, 'Pleats']
  ];
  const NECK_STYLES = { round: 'Round', v: 'V', boat: 'Boat', square: 'Square', sweetheart: 'Sweetheart', high: 'High', chinese: 'Chinese collar',
    collar: 'Collar', u: 'U', deep: 'Deep', band: 'Band', mandarin: 'Mandarin', keyhole: 'Keyhole', gol: 'Round' };
  const SLEEVE_STYLES = { full: 'Full', half: 'Half', short: 'Short', long: 'Long', '3/4': '3/4', 'three fourth': '3/4', 'teen chauthai': '3/4',
    elbow: 'Elbow', cap: 'Cap', puff: 'Puff', bell: 'Bell' };

  const WEEKDAYS = [
    [0, ['sunday', 'ravivar', 'raviwar', 'itvaar', 'itwar', 'itwaar', 'etwar', 'itvar']],
    [1, ['monday', 'somvar', 'somvaar', 'somwar']],
    [2, ['tuesday', 'mangalvar', 'mangalwar', 'mangalvaar']],
    [3, ['wednesday', 'budhvar', 'budhwar', 'budhvaar']],
    [4, ['thursday', 'guruvar', 'guruwar', 'veervar', 'brihaspativar', 'jumeraat']],
    [5, ['friday', 'shukravar', 'shukrawar', 'shukrvar', 'jumma']],
    [6, ['saturday', 'shanivar', 'shaniwar', 'shanivaar']]
  ];
  const MONTHS = [['january', 'jan'], ['february', 'feb'], ['march', 'mar'], ['april', 'apr'], ['may'], ['june', 'jun'], ['july', 'jul'],
    ['august', 'aug'], ['september', 'sep', 'sept'], ['october', 'oct'], ['november', 'nov'], ['december', 'dec']];
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const HINDI_MARKERS = /\b(hai|hain|ka|ki|ke|kya|karna|banana|banani|tak|kal|aaj|nahi|nahin|haan|kar|dena|mein|ko|ne|ji|batao|thi|tha|wala|aur|kab|kin|kaun|kitne|diya|diye|naap|sahi|theek|thik|ruko|parson|gaya|gayi|hoga|bhejo|rakhna|rakho|wapas|pehle|mera|meri)\b/;

  const PARTICLES = new Set(['ka', 'ki', 'ke', 'ne', 'ko', 'wala', 'wali', 'wale', 'se']);
  const STOP = new Set([].concat(
    ...FIELDS.map((f) => f.syn), ...GARMENTS.map((g) => g[0].split(' ')), ...COLORS.map((c) => c[0].split(' ')), FABRICS,
    ...WEEKDAYS.map((w) => w[1]), ...MONTHS, Object.keys(NECK_STYLES), Object.keys(SLEEVE_STYLES),
    ['ka', 'ki', 'ke', 'ne', 'ko', 'se', 'wala', 'wali', 'wale', 'mera', 'meri', 'mere', 'uska', 'uski', 'uske', 'unka', 'unki', 'unke', 'iska',
      'iski', 'is', 'us', 'yeh', 'ye', 'woh', 'wo', 'aaj', 'kal', 'parson', 'delivery', 'deliver', 'order', 'orders', 'naap', 'nap', 'measurement',
      'measurements', 'size', 'last', 'pichla', 'pichle', 'pichhla', 'purana', 'purane', 'naya', 'nayi', 'naye', 'new', 'design', 'total', 'advance',
      'kapda', 'kapde', 'kapdon', 'customer', 'customers', 'grahak', 'kin', 'kaun', 'kis', 'kya', 'the', 'a', 'an', 'and', 'aur', 'bhi', 'hai',
      'hain', 'tha', 'thi', 'sab', 'sabhi', 'saare', 'inch', 'inches', 'ready', 'my', 'his', 'her', 'their', 'this', 'that', 'which', 'what', 'all',
      'tak', 'mein', 'me', 'banana', 'banani', 'banane', 'karna', 'kar', 'do', 'dena', 'de', 'diya', 'diye', 'ho', 'gaya', 'gayi', 'gaye', 'ban',
      'abhi', 'please', 'plz', 'bhai', 'didi', 'aunty', 'uncle', 'madam', 'sir', 'ek', 'naam', 'name', 'kab', 'status', 'batao', 'bolo', 'rs',
      'rupaye', 'rupay', 'rupees', 'jama', 'paid', 'haan', 'nahi', 'ok', 'okay', 'theek', 'sahi', 'galat', 'cancel', 'ruko', 'liye', 'for', 'of',
      'to', 'is', 'was', 'tell', 'me', 'show', 'get', 'make', 'stitch', 'silai', 'sila', 'silna', 'neck', 'sleeve', 'sleeves', 'wapas', 'kaam',
      'astar', 'lining', 'piping', 'zip', 'button', 'buttons', 'pocket', 'loose', 'fitting', 'tayyar', 'taiyar', 'tomorrow', 'today', 'week',
      'hafte', 'agle', 'next', 'din', 'saath', 'with', 'wali', 'jo', 'ji', 'customer', 'usne', 'maine', 'ab', 'phir', 'fir', 'number', 'date',
      'tarikh', 'chahiye', 'rakhna', 'rakho', 'banao', 'bana', 'shape', 'style', 'fabric', 'kapda', 'cloth', 'colour', 'color', 'rang', 'wala'])
  );

  // ---------------------------------------------------------------------------
  // 4. Extractors
  // ---------------------------------------------------------------------------
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'); }
  const FIELD_RES = FIELDS.map((f) => {
    const syn = f.syn.slice().sort((a, b) => b.length - a.length).map(escapeRe).join('|');
    return {
      key: f.key,
      re: new RegExp('(?:^|[^a-z])(?:' + syn + ')(?:\\s+(?:ka|ki|ke|hai|is|size|naap|measurement|around|approx|lagbhag|rakho|rakhna|kar|do|,))*\\s+(\\d+(?:\\.\\d+)?)(?:\\s*(inches|inch|in|cm|centimeters?|centimetres?))?(?![\\d])', 'g')
    };
  });

  function extractMeasurements(norm) {
    const m = {};
    FIELD_RES.forEach(({ key, re }) => {
      re.lastIndex = 0;
      let r;
      while ((r = re.exec(norm))) {
        const unit = r[2] && r[2].startsWith('c') ? 'cm' : 'inch';
        m[key] = { value: Number(r[1]), unit };
      }
    });
    return m;
  }

  function findFirst(norm, list) {
    let best = null;
    list.forEach(([word, label]) => {
      const re = new RegExp('(?:^|\\s)' + escapeRe(word) + '(?=\\s|$)');
      const r = re.exec(norm);
      if (r && (best === null || r.index < best.index || (r.index === best.index && word.length > best.word.length))) best = { index: r.index, word, label };
    });
    return best ? best.label : null;
  }

  function extractGarment(norm) { return findFirst(norm, GARMENTS); }
  function extractColor(norm) { return findFirst(norm, COLORS); }
  function extractFabric(norm) {
    const f = findFirst(norm, FABRICS.map((x) => [x, x.charAt(0).toUpperCase() + x.slice(1)]));
    return f === 'Woollen' ? 'Wool' : f;
  }

  function extractNotes(norm) {
    const notes = [];
    const neckA = /(?:^|\s)(round|v|boat|square|sweetheart|high|chinese|collar|u|deep|band|mandarin|keyhole|gol)\s+(?:shape\s+|wala\s+|wali\s+|ka\s+)?(neck|gala|gale)(?=\s|$)/.exec(norm);
    const neckB = /(?:^|\s)(?:neck|gala|gale)\s+(?:ka\s+|ki\s+|design\s+|shape\s+|style\s+)*(round|v|boat|square|sweetheart|high|chinese|collar|u|deep|band|mandarin|keyhole|gol)(?=\s|$)/.exec(norm);
    const neck = neckA ? neckA[1] : neckB ? neckB[1] : null;
    if (neck) notes.push(NECK_STYLES[neck] + ' neck');
    const sl = /(?:^|\s)(full|half|short|long|3\/4|three fourth|teen chauthai|elbow|cap|puff|bell)\s+(?:length\s+)?(sleeves?|bazu|baju|aasteen|astin|asteen)(?=\s|$)/.exec(norm);
    if (sl) notes.push(SLEEVE_STYLES[sl[1]] + ' sleeves');
    else if (/\b(sleeveless|bina bazu|bina baju|bina aasteen)\b/.test(norm)) notes.push('Sleeveless');
    NOTE_KEYWORDS.forEach(([re, label]) => { if (re.test(norm) && notes.indexOf(label) < 0) notes.push(label); });
    return notes;
  }

  function toISO(d) {
    const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, '0'); const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function fromISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  function parseDate(norm, today) {
    const t = startOfDay(today || new Date());
    let r;
    if (/\b(day after tomorrow|parson|parso|parsoon|parsõ)\b/.test(norm)) return toISO(addDays(t, 2));
    if (/\bnarson\b/.test(norm)) return toISO(addDays(t, 3));
    // explicit dates: "5 tarikh", "5th december", "december 5"
    for (let mi = 0; mi < MONTHS.length; mi++) {
      const names = MONTHS[mi].join('|');
      const a = new RegExp('(?:^|\\s)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:' + names + ')(?=\\s|$)').exec(norm);
      const b = new RegExp('(?:^|\\s)(?:' + names + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s|$)').exec(norm);
      const day = a ? Number(a[1]) : b ? Number(b[1]) : null;
      if (day && day <= 31) {
        let d = new Date(t.getFullYear(), mi, day);
        if (d < t) d = new Date(t.getFullYear() + 1, mi, day);
        return toISO(d);
      }
    }
    if ((r = /(?:^|\s)(\d{1,2})(?:st|nd|rd|th)?\s+(?:tarikh|tareekh|tarik|date)(?=\s|$)/.exec(norm)) || (r = /(?:^|\s)(\d{1,2})(st|nd|rd|th)(?=\s|$)/.exec(norm))) {
      const day = Number(r[1]);
      if (day >= 1 && day <= 31) {
        let d = new Date(t.getFullYear(), t.getMonth(), day);
        if (d < t) d = new Date(t.getFullYear(), t.getMonth() + 1, day);
        return toISO(d);
      }
    }
    if ((r = /(?:^|\s)(\d{1,2})\s+(?:din|days?)(?=\s|$)/.exec(norm))) return toISO(addDays(t, Number(r[1])));
    if ((r = /(?:^|\s)(\d{1,2})\s+(?:hafte|hafton|weeks?)(?=\s|$)/.exec(norm))) return toISO(addDays(t, 7 * Number(r[1])));
    for (const [dow, names] of WEEKDAYS) {
      if (new RegExp('(?:^|\\s)(?:' + names.join('|') + ')(?=\\s|$)').test(norm)) {
        let ahead = (dow - t.getDay() + 7) % 7;
        if (ahead === 0) ahead = 7;
        return toISO(addDays(t, ahead));
      }
    }
    if (/\b(agle hafte|next week|ek hafte|ek hafta|hafte mein|hafte bhar)\b/.test(norm)) return toISO(addDays(t, 7));
    if (/\b(kal|tomorrow|kl)\b/.test(norm)) return toISO(addDays(t, 1));
    if (/\b(aaj|today|abhi|aj)\b/.test(norm)) return toISO(t);
    return null;
  }

  function extractAmount(norm, words) {
    const w = words.join('|');
    const cur = '(?:rs|rupees?|rupaye|rupay|rupya|rupiya|rupye)';
    let r = new RegExp('(?:^|\\s)(?:' + w + ')\\s+(?:me|mein|of|hai|ka|ki|=|:)?\\s*(?:' + cur + '\\s+)?(\\d{2,6})(?![\\d.])').exec(norm);
    if (r) return Number(r[1]);
    r = new RegExp('(?:^|\\s)(?:' + cur + '\\s+)?(\\d{2,6})\\s+(?:' + cur + '\\s+)?(?:ka\\s+|ki\\s+|ke\\s+)?(?:' + w + ')(?=\\s|$)').exec(norm);
    return r ? Number(r[1]) : null;
  }
  const ADVANCE_WORDS = ['advance', 'adv', 'jama', 'paid', 'diya', 'diye', 'de diya', 'de diye', 'diya hai', 'pay kiya', 'payment'];
  const PRICE_WORDS = ['total', 'price', 'rate', 'charge', 'charges', 'silai', 'stitching', 'cost', 'kharcha', 'lagenge', 'lagega', 'bill'];

  function extractPhone(norm) {
    const compact = norm.replace(/(\d)\s+(?=\d)/g, '$1');
    const r = /(?:^|\D)(?:\+?91)?([6-9]\d{9})(?!\d)/.exec(compact);
    return r ? r[1] : null;
  }

  function titleCase(s) { return s.split(' ').map((w) => (w === 'ji' ? 'ji' : w.charAt(0).toUpperCase() + w.slice(1))).join(' '); }

  function extractName(norm) {
    const tokens = norm.split(' ').filter((x) => x && x !== ',');
    // explicit: "naam Riya hai", "customer Riya", "name is Riya"
    for (let i = 0; i < tokens.length - 1; i++) {
      if (['naam', 'name', 'customer', 'grahak'].indexOf(tokens[i]) >= 0) {
        let j = i + 1;
        while (j < tokens.length && ['hai', 'is', 'ka', 'ki', ':'].indexOf(tokens[j]) >= 0) j++;
        const got = [];
        while (j < tokens.length && got.length < 2 && isNameToken(tokens[j])) got.push(tokens[j++]);
        if (got.length) return titleCase(got.join(' '));
      }
    }
    // "Riya ka", "Sharma ji ka", "Amit ne", "Riya ke liye"
    for (let i = 1; i < tokens.length; i++) {
      if (!PARTICLES.has(tokens[i])) continue;
      let j = i - 1;
      const got = [];
      if (tokens[j] === 'ji' && j > 0 && isNameToken(tokens[j - 1])) { got.unshift('ji'); j--; }
      while (j >= 0 && got.filter((g) => g !== 'ji').length < 2 && isNameToken(tokens[j])) { got.unshift(tokens[j]); j--; }
      if (got.length && got.some((g) => g !== 'ji')) return titleCase(got.join(' '));
    }
    // English: "for Riya", "of Riya"
    for (let i = 0; i < tokens.length - 1; i++) {
      if ((tokens[i] === 'for' || tokens[i] === 'of') && isNameToken(tokens[i + 1])) {
        const got = [tokens[i + 1]];
        if (tokens[i + 2] && isNameToken(tokens[i + 2])) got.push(tokens[i + 2]);
        return titleCase(got.join(' '));
      }
    }
    return null;
  }
  function isNameToken(t) { return !!t && /^[a-zऀ-ॿ]{2,}$/.test(t) && !STOP.has(t) && HINDI_NUM[t] === undefined && SMALL_NUM[t] === undefined; }

  // Words left after removing vocabulary, used when we asked "customer ka naam?"
  function bareName(norm) {
    const got = norm.split(' ').filter(isNameToken).slice(0, 2);
    return got.length ? titleCase(got.join(' ')) : null;
  }

  function extractOrder(text, today) {
    const norm = normalize(text);
    const o = {};
    const name = extractName(norm); if (name) o.customer = name;
    const g = extractGarment(norm); if (g) o.garment = g;
    const c = extractColor(norm); if (c) o.color = c;
    const f = extractFabric(norm); if (f) o.fabric = f;
    const m = extractMeasurements(norm); if (Object.keys(m).length) o.measurements = m;
    const n = extractNotes(norm); if (n.length) o.notes = n;
    const d = parseDate(norm, today); if (d) o.delivery = d;
    const adv = extractAmount(norm, ADVANCE_WORDS); if (adv) o.advance = adv;
    const price = extractAmount(norm, PRICE_WORDS); if (price) o.price = price;
    const ph = extractPhone(norm); if (ph) o.phone = ph;
    return { norm, order: o };
  }

  // ---------------------------------------------------------------------------
  // 5. Intents & helpers
  // ---------------------------------------------------------------------------
  const YES_RE = /^(?:ji\s+)?(haan|haa|han|ha|haanji|haan ji|ji haan|yes|yeah|yup|yep|ok|okay|ok ji|theek hai|thik hai|theek|thik|sahi hai|sahi|bilkul|correct|right|done|save|save karo|save kar do|kar do|perfect|confirm|haan sahi hai|haan theek hai|ho gaya|chalega)(?:\s+(?:hai|ji|sahi|theek|bilkul|save|kar|do|karo|hai ji|sab|sahi hai|theek hai|,|please))*$/;
  const NO_RE = /^(?:ji\s+)?(nahi|nahin|na|no|nope|galat|wrong|mat|nai|nhi)(\s|$)/;
  const CANCEL_RE = /(^|\s)(cancel|ruko|ruk jao|stop|rehne do|rahne do|chhodo|chodo|band karo|mat banao|abort)(\s|$)/;
  const UNDO_RE = /(^|\s)(undo|pehle wala|pehle wali|pehle vala|wapas karo|wapas kar do|purana wala|revert|previous)(\s|$)/;
  const HELP_RE = /(^|\s)(help|madad|kya kar sakte|kaise use|kya bolun|how to use)(\s|$)/;

  function isYes(norm) { const s = norm.replace(/\s*,\s*/g, ' ').trim(); return YES_RE.test(s); }
  function isNo(norm) { return NO_RE.test(norm.replace(/^,\s*/, '')); }
  function isCancel(norm) { return CANCEL_RE.test(norm); }
  function isUndo(norm) { return UNDO_RE.test(norm); }
  function isHelp(norm) { return HELP_RE.test(norm); }
  function detectLang(norm) { return HINDI_MARKERS.test(norm) ? 'hi' : 'en'; }

  function classify(text, today) {
    const { norm, order } = extractOrder(text, today);
    const hasMeas = !!order.measurements;
    const lang = detectLang(norm);
    const base = { norm, order, lang };
    if (!/[a-z0-9ऀ-ॿ]/.test(norm)) return Object.assign(base, { intent: 'noise' });
    if (isCancel(norm)) return Object.assign(base, { intent: 'cancel' });
    if (isHelp(norm)) return Object.assign(base, { intent: 'help' });
    if (/(^|\s)(draft|adhura|adhoora)(\s|$)/.test(norm) && /(wapas|continue|jaari|kholo|dikhao|resume)/.test(norm)) return Object.assign(base, { intent: 'resume_draft' });
    const isQuestion = /(^|\s)(kin|kaun|kaunse|kaunsi|kya|kitne|kitni|kab|batao|bataiye|bata|list|which|what|when|show|tell|dikhao|hai kya|how many|status)(\s|$)/.test(norm);
    if (!hasMeas) {
      if (/(deliver|delivery|deliveries|dena hai|deni hai|dene hai|dene hain|kapde dene|due)/.test(norm) && isQuestion) return Object.assign(base, { intent: 'deliveries' });
      if (/(measurement|naap|nap|size|maap)/.test(norm) && isQuestion) return Object.assign(base, { intent: 'measurements' });
      if (/(deliver ho gaya|deliver ho gayi|deliver kar diya|deliver kar di|de diya customer|le gaya|le gayi|le gaye|delivered|picked up|pick up kar)/.test(norm)) return Object.assign(base, { intent: 'mark_delivered' });
      if (/(ready hai|ready ho gaya|ready ho gayi|ready ho gaye|ready kar diya|ready kar di|taiyar hai|tayyar hai|taiyar ho|tayyar ho|ban gaya|ban gayi|ban gaye|bann gaya|is ready|is done|finished|complete ho)/.test(norm) && !/(tak|by)\s+ready/.test(norm)) return Object.assign(base, { intent: 'mark_ready' });
      if (/(cutting|katai)/.test(norm) && /(ho gayi|ho gaya|shuru|start|done|kar di|kar diya|chal rahi)/.test(norm)) return Object.assign(base, { intent: 'mark_cutting' });
      if (/(silai|stitching)/.test(norm) && /(shuru|start|chal rahi|ho rahi|kar raha|kar rahi)/.test(norm)) return Object.assign(base, { intent: 'mark_stitching' });
      if (order.advance && !order.garment) return Object.assign(base, { intent: 'payment' });
      if (/(kab tak|kab ready|kab milega|kab milegi|kab dena|status|kahan tak|kitna hua|ready hua|ho gaya kya|when)/.test(norm)) return Object.assign(base, { intent: 'status' });
    }
    if (hasMeas || order.garment) return Object.assign(base, { intent: 'new_order' });
    if (isYes(norm)) return Object.assign(base, { intent: 'yes' });
    if (isNo(norm)) return Object.assign(base, { intent: 'no' });
    return Object.assign(base, { intent: 'unknown' });
  }

  // A measurement outside its normal range, e.g. waist 300 → suggest 30.
  function rangeIssue(key, m) {
    const f = FIELD_BY_KEY[key];
    if (!f || !m) return null;
    const inch = m.unit === 'cm' ? m.value / 2.54 : m.value;
    if (inch >= f.range[0] && inch <= f.range[1]) return null;
    const cands = [m.value / 10, m.value / 100, m.value * 10].map((v) => Math.round(v * 10) / 10)
      .filter((v) => { const vi = m.unit === 'cm' ? v / 2.54 : v; return vi >= f.range[0] && vi <= f.range[1]; });
    return { key, value: m.value, suggestion: cands.length ? cands[0] : null };
  }

  function fieldLabel(key, lang) { const f = FIELD_BY_KEY[key]; return f ? (lang === 'hi' ? f.hi : f.label) : key; }
  function particle(garment) { return FEMININE_GARMENTS.indexOf(garment) >= 0 ? 'ki' : 'ka'; }

  function formatDate(iso, today) {
    if (!iso) return '';
    const d = fromISO(iso);
    const t = startOfDay(today || new Date());
    const diff = Math.round((d - t) / 86400000);
    const base = DAY_NAMES[d.getDay()] + ', ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()];
    if (diff === 0) return 'today, ' + base;
    if (diff === 1) return 'tomorrow, ' + base;
    return base;
  }
  function formatDateHi(iso, today) {
    if (!iso) return '';
    const d = fromISO(iso);
    const t = startOfDay(today || new Date());
    const diff = Math.round((d - t) / 86400000);
    const base = DAY_NAMES[d.getDay()] + ', ' + d.getDate() + ' ' + MONTH_NAMES[d.getMonth()];
    if (diff === 0) return 'aaj, ' + base;
    if (diff === 1) return 'kal, ' + base;
    return base;
  }

  function measurementText(meas, lang) {
    if (!meas) return '';
    const keys = FIELDS.map((f) => f.key).filter((k) => meas[k]);
    return keys.map((k) => fieldLabel(k, lang) + ' ' + meas[k].value + (meas[k].unit === 'cm' ? ' cm' : '')).join(', ');
  }

  return {
    normalize, romanise, transliterate, numberize, extractOrder, extractName, bareName, extractMeasurements, extractGarment, parseDate,
    extractAmount, classify, isYes, isNo, isCancel, isUndo, detectLang, rangeIssue, fieldLabel, particle, formatDate, formatDateHi,
    measurementText, titleCase, toISO, fromISO, addDays, startOfDay, FIELDS, FIELD_BY_KEY, ADVANCE_WORDS, PRICE_WORDS,
    VOCABULARY: [].concat(...FIELDS.map((f) => f.syn), GARMENTS.map((g) => g[0]), FABRICS, ['astar', 'fall pico', 'Silai Saathi', 'naap', 'mohri'])
  };
});
