# Sentinel Pulse

מפת מחקר: React + Vite + Leaflet, עם Supabase (בסיס נתונים, התחברות, עדכונים בזמן אמת) ואירוח ב-Vercel.
הועבר מ-Base44; הקוד ממשיך לקרוא ל-`base44.entities...`, ו-`src/api/base44Client.js` מתרגם את הקריאות ל-Supabase.

## הקמה

1. **Supabase** — שתי המיגרציות בתיקייה `supabase/migrations/` יוצרות את הטבלאות ומייבאות את כל הנתונים מ-Base44 (כולל כתובת האימייל המורשית). עם חיבור GitHub של Supabase הן רצות אוטומטית בדחיפה לענף `main`; בלי החיבור, הרץ אותן לפי הסדר ב-SQL Editor.
2. **Vercel** — ייבא את הריפו והגדר את משתני הסביבה `VITE_SUPABASE_URL` ו-`VITE_SUPABASE_ANON_KEY` (מ-Supabase > Project Settings > API).
3. **כניסה** — בלי סיסמה: מזינים אימייל ומקבלים קישור כניסה חד־פעמי. ב-Supabase > Authentication > URL Configuration קבע את Site URL לכתובת האתר ב-Vercel, אחרת הקישור יוביל ל-localhost. רק כתובות שברשימת המורשים מקבלות גישה לנתונים.
4. **AI** — הכלים "חוקר שטח" ו"תרגום" רצים דרך `api/llm.js` על Vercel AI Gateway, בלי מפתח API. נדרש שה-AI Gateway יהיה פעיל בצוות ב-Vercel (אמצעי תשלום רשום; אין חיוב במודלים של ה-Free Tier).

## שכבות אוטומטיות

בפאנל "שכבות חיות" יש ארבע שכבות שמתעדכנות לבד, וכל אחת נכבית במתג. הן מצוירות מתחת לצורות ולנקודות ולא קולטות לחיצות.

- **צבע אדום** — `api/alerts.js`, כל 15 שניות, מ-tzevaadom.co.il. מקור לא רשמי, לתיעוד ומחקר בלבד. גבולות היישובים ב-`public/alert-areas.json` מתוך eladnava/pikud-haoref-api (רישיון Apache-2.0).
- **קווי חזית** — `src/lib/areaParts.js`. אוקראינה: קובץ יומי של DeepState מתוך cyterat/deepstate-map-data (GPL-3.0). תימן, סודאן וסאהל: שטחי השליטה של Global Situation Monitor (HassMax/situationmonitor), שנבנים מדיווחים וממפות ויקיפדיה (CC BY-SA 4.0). סוריה: INSS (ינואר 2026). הודו מול סין ופקיסטן: קווי הגבול של משרד החוץ האמריקאי (LSIB 11.3.1, אפריל 2024, נחלת הכלל), קווים מוכללים שאינם מתעדכנים.
- **ישראל: קווים ושטחים** — `src/lib/areaParts.js`. הקו הצהוב בעזה: IOM. הקו הצהוב בלבנון: INSS. שטחי A, B ואדמות מדינה: מפת "מידע לציבור" של המנהל האזרחי. צווי תפיסה (עד סוף 2009): אשכול יהודה ושומרון. גבול האזור (להצגת שטח C): הלמ"ס. הנתונים נקראים ישירות מהמפרסם בכל פעם ולא נשמרים כאן.
- **מטוסים** — `api/aircraft.js`, כל 30 שניות, מ-adsb.lol (ODbL), וכשהוא לא עונה מ-adsb.fi (לשימוש אישי ולא מסחרי). צבאיים מכל העולם, ואזרחיים סביב מרכז המפה.

## פרטיות

האתר פרטי: התחברות לבדה לא מספיקה. רק כתובות שמופיעות בטבלה `allowed_emails` יכולות לקרוא או לכתוב נתונים ולהשתמש ב-AI, והבדיקה נעשית במסד הנתונים עצמו.

```sql
insert into public.allowed_emails (email) values ('someone@example.com');
```

## פיתוח מקומי

```bash
cp .env.example .env
```

```bash
npm install
```

```bash
npm run dev
```

## נתונים

`npm run seed` בונה מחדש את מיגרציית הנתונים מקובצי ה-CSV שבתיקייה `data/`.
