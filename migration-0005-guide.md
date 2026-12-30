# מיגרציה 0005 — מחיקת נתוני ענן + מדריך הפעלה ידנית

## מה היא עושה
- מגדירה `public.sa_delete_account_data(p_key text) returns boolean` עם `security definer`.
- מזהה חשבון רק דרך `sa.account_for(p_key)`, כלומר רק בעל מפתח המכשיר (64 תווי hex) יכול למחוק.
- מוחקת קודם את מפתח ה-Gemini מה-Vault: `gemini_<account_id>`, אם הטבלה קיימת.
- מוחקת את `sa.accounts(id)` — כל הנתונים של החשבון נמחקים ב-cascade: `records, jobs, job_logs, approvals, morning_reports`.
- מחזירה `true` רק אם נמחקה שורה אחת, כדי שהאפליקציה לא תטען הצלחה בלי אישור שרת.

## למה לא אוטומטית
כמו 0004, היא תוספתית וצריכה הרצה ידנית ב-SQL Editor של פרויקט ה-Supabase.

## איך מריצים
1. פתח Supabase > פרויקט שלך > SQL Editor > New query.
2. הדבק את התוכן של `supabase/migrations/0005_delete_account_data.sql`.
3. Run. אם יש שגיאה על הרשאות, הרץ כ-owner של ה-DB.
4. ודא שהפונקציה קיימת:
```sql
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and proname='sa_delete_account_data';
-- אמור להחזיר sa_delete_account_data
```
5. בדוק הרשאות:
```sql
select grantee, privilege_type from information_schema.routine_privileges
where routine_name='sa_delete_account_data';
-- אמור להראות anon, authenticated, service_role עם EXECUTE, לא public
```

## בדיקת אפליקציה
- אחרי המיגרציה, בהגדרות > ענן, השדה "מחק נתוני ענן" עם הקלדת "מחק נתוני ענן" ושם מאשר אמור להצליח ולמחוק מקומית מפתח ו-consent.
- אם המיגרציה לא הורצה, הכפתור נכשל עם "השרת לא אישר מחיקה" ולא מוחק כלום מקומית.

## בדיקות אוטומטיות
- `__tests__/cloud-delete-migration.test.ts` — בודקת שה-SQL מכיל קריאה ל-account_for, מחיקת חשבון ו-Vault, והרשאות נכונות.
- `__tests__/cloud-approvals.test.ts` — בודקת את שער הזהות של אישורי הענן:
  - אדם עם שם יכול לאשר וזהותו נרשמת ביומן
  - שם ריק ו"הסוכן" נדחים לפני כל RPC
  - אישור שכבר הוכרע מחזיר false ולא נרשם

הרצה מהירה בלי תלויות:
```
node /mnt/data/check-cloud-approvals.mjs
# מצופה: 3 פעמים pass
```

## התראות
- אין שחזור אחרי מחיקה. המיגרציה לא משחזרת נתונים.
- אם יש כמה מכשירים עם אותו חשבון (עד 3), המחיקה מוחקת לכולם.
