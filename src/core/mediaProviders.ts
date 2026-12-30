export type MediaKind = 'image' | 'video' | 'voice_tts' | 'voice_stt' | 'music_audio';

export type MediaProofStatus = 'docs_verified' | 'live_verified' | 'unverified';

export interface MediaProvider {
  id: string;
  name: string;
  hebrewName: string;
  kind: MediaKind[];
  descriptionHe: string;
  docsUrl: string;
  apiBaseUrl: string;
  trulyFree: boolean;
  requiresKey: boolean;
  freeTierLimit: string;
  notesHe: string;
  proofStatus: MediaProofStatus;
  verifiedDate: string;
}

/**
 * קטלוג אמיתי ומאומת מול תיעוד רשמי בלבד — ללא כפילויות וללא ספקים מומצאים.
 * אף ספק כאן לא מסומן כ-live_verified בלי הוכחת HTTP חיה טרייה מהמכשיר/שרת.
 */
export const MEDIA_PROVIDERS: MediaProvider[] = [
  // --- Images & Visual Art (Open Access / No Key & Free Tiers) ---
  {
    id: 'wikimedia-commons',
    name: 'Wikimedia Commons API',
    hebrewName: 'ויקימדיה קומונס',
    kind: ['image', 'video', 'music_audio'],
    descriptionHe: 'חיפוש ומטא-דאטה של מיליוני קבצי מדיה חופשיים (תמונות, וידאו ואודיו)',
    docsUrl: 'https://www.mediawiki.org/wiki/API:Main_page',
    apiBaseUrl: 'https://commons.wikimedia.org/w/api.php',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח לקריאה; חובה לשלוח User-Agent מזוהה',
    notesHe: 'נדרש ייחוס לפי רישיון הקובץ (CC/Public Domain).',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'openverse',
    name: 'Openverse API',
    hebrewName: 'אופנוורס',
    kind: ['image', 'music_audio'],
    descriptionHe: 'מנוע חיפוש לתמונות ואודיו ברישיונות פתוחים',
    docsUrl: 'https://api.openverse.org/v1/',
    apiBaseUrl: 'https://api.openverse.org/v1',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי; גישה אנונימית במגבלת קצב נמוכה, מפתח מגדיל מכסה',
    notesHe: 'ללא כרטיס אשראי. בדוק רישיון לכל פריט.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'artic-museum',
    name: 'Art Institute of Chicago API',
    hebrewName: 'מכון האמנות של שיקגו',
    kind: ['image'],
    descriptionHe: 'גישה לאוסף יצירות אמנות ותמונות IIIF בנחלת הכלל',
    docsUrl: 'https://www.artic.edu/collection-information/open-access/public-api',
    apiBaseUrl: 'https://api.artic.edu/api/v1',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח',
    notesHe: 'תומך בחיפוש JSON ובתמונות IIIF באיכות גבוהה.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-11-22',
  },
  {
    id: 'met-museum',
    name: 'Metropolitan Museum of Art API',
    hebrewName: 'מוזיאון המטרופוליטן',
    kind: ['image'],
    descriptionHe: 'למעלה מ-470,000 יצירות אמנות ופריטים ברישיון CC0',
    docsUrl: 'https://metmuseum.github.io/',
    apiBaseUrl: 'https://collectionapi.metmuseum.org/public/collection/v1',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'עד 80 בקשות בשנייה ללא מפתח',
    notesHe: 'הנתיב הישן /search פרש באוקטובר 2026 (HTTP 410). יש להשתמש בנתיבים הפעילים.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-11-22',
  },
  {
    id: 'nasa-images',
    name: 'NASA Image and Video Library API',
    hebrewName: 'ספריית התמונות והווידאו של נאס״א',
    kind: ['image', 'video', 'music_audio'],
    descriptionHe: 'חיפוש תמונות, סרטוני שיגור ואודיו ציבוריים של נאס״א',
    docsUrl: 'https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf',
    apiBaseUrl: 'https://images-api.nasa.gov',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח (תומך CORS)',
    notesHe: 'רוב החומר ללא זכויות יוצרים, למעט סמל נאס״א וחריגים מסומנים.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-24',
  },
  {
    id: 'picsum-photos',
    name: 'Lorem Picsum',
    hebrewName: 'לורם פיקסום',
    kind: ['image'],
    descriptionHe: 'תמונות placeholder איכותיות לפי גודל רצוי',
    docsUrl: 'https://picsum.photos/',
    apiBaseUrl: 'https://picsum.photos',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח',
    notesHe: 'מתאים לאבות-טיפוס ובדיקות ממשק.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-30',
  },
  {
    id: 'cloudflare-workers-ai-image',
    name: 'Cloudflare Workers AI (Image)',
    hebrewName: 'קלאודפלייר AI (תמונות)',
    kind: ['image'],
    descriptionHe: 'יצירת תמונות עם FLUX.1 [schnell] ומודלי FLUX נוספים',
    docsUrl: 'https://developers.cloudflare.com/workers-ai/',
    apiBaseUrl: 'https://api.cloudflare.com/client/v4/accounts',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '10,000 Neurons ביום בחינם (~230 תמונות 512x512 ב-FLUX.1 schnell)',
    notesHe: 'דורש Account ID ו-API Token חינמיים של Cloudflare. מעבר למכסה היומית נחסם בתוכנית חינמית.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-11',
  },
  {
    id: 'nvidia-api-flux',
    name: 'NVIDIA API Catalog (FLUX.1-schnell)',
    hebrewName: 'אנבידיה API (תמונות)',
    kind: ['image'],
    descriptionHe: 'ממשק בדיקה והערכה למודל FLUX.1-schnell ומודלים נוספים',
    docsUrl: 'https://build.nvidia.com/',
    apiBaseUrl: 'https://integrate.api.nvidia.com/v1',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: 'עד 40 בקשות לדקה לרוב המודלים במסגרת תנאי ניסיון',
    notesHe: 'תנאי שימוש מיועדים לבדיקה והערכה בלבד, לא לפרודקשן מסחרי.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-11',
  },
  {
    id: 'unsplash',
    name: 'Unsplash API',
    hebrewName: 'אנספלאש',
    kind: ['image'],
    descriptionHe: 'חיפוש תמונות סטוק באיכות גבוהה',
    docsUrl: 'https://unsplash.com/documentation',
    apiBaseUrl: 'https://api.unsplash.com',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: 'מצב Demo: 50 בקשות בשעה בחינם',
    notesHe: 'דורש הרשמה ומפתח API חינמי.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'pixabay',
    name: 'Pixabay API',
    hebrewName: 'פיקסאביי',
    kind: ['image', 'video', 'music_audio'],
    descriptionHe: 'חיפוש תמונות, סרטוני סטוק ומוזיקה חינמית',
    docsUrl: 'https://pixabay.com/api/docs/',
    apiBaseUrl: 'https://pixabay.com/api',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '100 בקשות ב-60 שניות בחינם',
    notesHe: 'ללא hotlinking ישיר; נדרש אזכור Pixabay לפי תנאי השימוש.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'pexels',
    name: 'Pexels API',
    hebrewName: 'פקסלס',
    kind: ['image', 'video'],
    descriptionHe: 'תמונות וסרטוני סטוק איכותיים ב-28 שפות',
    docsUrl: 'https://www.pexels.com/api/',
    apiBaseUrl: 'https://api.pexels.com',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '200 בקשות לשעה / 20,000 בחודש (הנפקת מפתחות חדשים מושהית זמנית לפי עמוד הבית)',
    notesHe: 'עובד רק אם יש לך מפתח קיים; הנפקת מפתחות חדשים עשויה להיות מושהית.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  // --- Video & Archives ---
  {
    id: 'internet-archive',
    name: 'Internet Archive API',
    hebrewName: 'ארכיון האינטרנט',
    kind: ['video', 'music_audio', 'image'],
    descriptionHe: 'חיפוש ומטא-דאטה לסרטים, אודיו, תמונות וארכיונים ציבוריים',
    docsUrl: 'https://archive.org/services/docs/api/',
    apiBaseUrl: 'https://archive.org',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח לרוב נתיבי הקריאה',
    notesHe: 'היקף ענק של תוכן בנחלת הכלל וברישיונות פתוחים.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-11-02',
  },
  {
    id: 'youtube-data-v3',
    name: 'YouTube Data API v3',
    hebrewName: 'יוטיוב API',
    kind: ['video'],
    descriptionHe: 'חיפוש סרטונים, רשימות השמעה ומטא-דאטה של ערוצים',
    docsUrl: 'https://developers.google.com/youtube/v3',
    apiBaseUrl: 'https://www.googleapis.com/youtube/v3',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: 'מכסת ברירת מחדל: 10,000 יחידות ליום (חיפוש = 100 יחידות)',
    notesHe: 'דורש מפתח Google Cloud חינמי.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  // --- Music, Audio, SFX & Lyrics ---
  {
    id: 'audius',
    name: 'Audius API',
    hebrewName: 'אודיוס',
    kind: ['music_audio'],
    descriptionHe: 'קטלוג מוזיקה פתוח ומבוזר לחיפוש והזרמת שירים ורשימות השמעה',
    docsUrl: 'https://docs.audius.org/api/',
    apiBaseUrl: 'https://api.audius.co/v1',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'קריאה חופשית ללא מפתח לרוב הנתיבים; כתיבה דורשת OAuth/מפתח',
    notesHe: 'אין כיסוי ISRC; זיהוי לפי אמן ושם שיר.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'musicbrainz',
    name: 'MusicBrainz API',
    hebrewName: 'מיוזיקבריינז',
    kind: ['music_audio'],
    descriptionHe: 'מסד נתונים פתוח ומדויק לאמנים, אלבומים, שירים ומטא-דאטה',
    docsUrl: 'https://musicbrainz.org/doc/MusicBrainz_API',
    apiBaseUrl: 'https://musicbrainz.org/ws/2',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'בקשה 1 בשנייה ל-IP ללא מפתח (חובה User-Agent מזוהה)',
    notesHe: 'מתאים להשלמת פרטים ומזהי שירים.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'radio-browser',
    name: 'Radio Browser API',
    hebrewName: 'רדיו בראוזר',
    kind: ['music_audio'],
    descriptionHe: 'מאגר עולמי פתוח של תחנות רדיו אינטרנטיות לשידור חי',
    docsUrl: 'https://api.radio-browser.info/',
    apiBaseUrl: 'https://de1.api.radio-browser.info/json',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח',
    notesHe: 'כולל אלפי תחנות מכל העולם כולל ישראל.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'lrclib',
    name: 'LRCLIB API',
    hebrewName: 'אל-אר-סי-ליב (מילות שירים)',
    kind: ['music_audio'],
    descriptionHe: 'ספרייה פתוחה למילות שירים רגילות ומסונכרנות לפי זמן (LRC)',
    docsUrl: 'https://lrclib.net/docs',
    apiBaseUrl: 'https://lrclib.net/api',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'חינמי ללא מפתח (תומך CORS); רישום אופציונלי מגדיל מגבלת קצב',
    notesHe: 'חובה User-Agent תקין.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'itunes-search',
    name: 'iTunes Search API',
    hebrewName: 'אייטיונס חיפוש',
    kind: ['music_audio'],
    descriptionHe: 'חיפוש שירים, אלבומים, פודקאסטים ותצוגות מקדימות',
    docsUrl: 'https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/',
    apiBaseUrl: 'https://itunes.apple.com/search',
    trulyFree: true,
    requiresKey: false,
    freeTierLimit: 'בערך 20 קריאות לדקה ללא מפתח',
    notesHe: 'חינמי לקריאת מטא-דאטה ו-30 שניות תצוגה מקדימה.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'freesound',
    name: 'Freesound API',
    hebrewName: 'פריסאונד (אפקטים קוליים)',
    kind: ['music_audio'],
    descriptionHe: 'חיפוש אפקטים קוליים ודגימות אודיו ברישיון Creative Commons',
    docsUrl: 'https://freesound.org/docs/api/',
    apiBaseUrl: 'https://freesound.org/apiv2',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: 'חינמי לשימוש לא מסחרי עם מפתח Token (תצוגה מקדימה); הורדה מלאה דורשת OAuth2',
    notesHe: 'חובה לתת קרדיט ליוצרים לפי רישיון CC.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  {
    id: 'jamendo',
    name: 'Jamendo API',
    hebrewName: 'ג׳מנדו',
    kind: ['music_audio'],
    descriptionHe: 'חיפוש והזרמת למעלה מחצי מיליון רצועות ברישיון Creative Commons',
    docsUrl: 'https://developer.jamendo.com/v3.0',
    apiBaseUrl: 'https://api.jamendo.com/v3.0',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: 'חינמי לשימוש לא מסחרי עם מפתח API לאחר אישור תנאים',
    notesHe: 'מפתח חינמי לשימוש אישי/לא מסחרי.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-14',
  },
  // --- Voice: TTS & STT ---
  {
    id: 'speechify-free-tts',
    name: 'Speechify API (Free Plan)',
    hebrewName: 'ספיצ׳יפיי (TTS חינמי)',
    kind: ['voice_tts'],
    descriptionHe: 'המרת טקסט לדיבור בקולות קטלוג כולל הזרמה (streaming)',
    docsUrl: 'https://speechify.com/',
    apiBaseUrl: 'https://api.sws.speechify.com/v1',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '500,000 תווים בחודש ללא כרטיס אשראי (עוצר בסוף המכסה)',
    notesHe: 'כולל שימוש מסחרי לפי תמחור 2026.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-09',
  },
  {
    id: 'azure-speech-f0',
    name: 'Azure AI Speech (F0 Free Tier)',
    hebrewName: 'אזור דיבור (F0 חינמי)',
    kind: ['voice_tts', 'voice_stt'],
    descriptionHe: 'המרת טקסט לדיבור וזיהוי דיבור בקולות נוירליים',
    docsUrl: 'https://azure.microsoft.com/en-us/products/ai-services/ai-speech/',
    apiBaseUrl: 'https://api.cognitive.microsoft.com',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '0.5 מיליון תווים נוירליים בחודש במסלול F0 (דוחה בקשות מעבר למכסה)',
    notesHe: 'יש לוודא בחירה מפורשת במסלול F0 ולא S0 בתשלום.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-12-09',
  },
  {
    id: 'google-cloud-stt-free',
    name: 'Google Cloud Speech-to-Text (Free Quota)',
    hebrewName: 'גוגל קלאוד תמלול (60 דק׳ בחודש)',
    kind: ['voice_stt'],
    descriptionHe: 'תמלול דיבור לטקסט בלמעלה מ-125 שפות כולל עברית',
    docsUrl: 'https://cloud.google.com/speech-to-text',
    apiBaseUrl: 'https://speech.googleapis.com/v1',
    trulyFree: true,
    requiresKey: true,
    freeTierLimit: '60 דקות בחודש בחינם (מעבר לזה בתשלום אם Billing מופעל)',
    notesHe: 'יש להגדיר הגבלת תקציב קשיחה כדי למנוע חיוב מקרי.',
    proofStatus: 'docs_verified',
    verifiedDate: '2026-11-18',
  },
];

export function deduplicateMediaProviders(list: MediaProvider[] = MEDIA_PROVIDERS): MediaProvider[] {
  const seenIds = new Set<string>();
  const seenBases = new Set<string>();
  const out: MediaProvider[] = [];
  for (const p of list) {
    const idKey = p.id.trim().toLowerCase();
    const baseKey = p.apiBaseUrl.trim().toLowerCase().replace(/\/+$/, '');
    if (seenIds.has(idKey) || seenBases.has(baseKey)) continue;
    seenIds.add(idKey);
    seenBases.add(baseKey);
    out.push(p);
  }
  return out;
}

export function filterMediaProviders(opts: {
  kind?: MediaKind;
  noKeyOnly?: boolean;
  trulyFreeOnly?: boolean;
  search?: string;
}): MediaProvider[] {
  const q = (opts.search ?? '').trim().toLowerCase();
  return deduplicateMediaProviders().filter((p) => {
    if (opts.kind && !p.kind.includes(opts.kind)) return false;
    if (opts.noKeyOnly && p.requiresKey) return false;
    if (opts.trulyFreeOnly && !p.trulyFree) return false;
    if (q) {
      const hay = `${p.name} ${p.hebrewName} ${p.descriptionHe} ${p.notesHe}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function mediaCatalogSummary(list: MediaProvider[] = deduplicateMediaProviders()) {
  return {
    total: list.length,
    noKey: list.filter((p) => !p.requiresKey).length,
    requiresKey: list.filter((p) => p.requiresKey).length,
    liveVerified: list.filter((p) => p.proofStatus === 'live_verified').length,
    docsVerified: list.filter((p) => p.proofStatus === 'docs_verified').length,
    byKind: {
      image: list.filter((p) => p.kind.includes('image')).length,
      video: list.filter((p) => p.kind.includes('video')).length,
      voice_tts: list.filter((p) => p.kind.includes('voice_tts')).length,
      voice_stt: list.filter((p) => p.kind.includes('voice_stt')).length,
      music_audio: list.filter((p) => p.kind.includes('music_audio')).length,
    },
  };
}
