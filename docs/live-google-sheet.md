## Live Google Sheet

Create a dedicated Google Cloud service account, enable the Google Sheets API in its project, and share the DRCT workbook with the service account as a Viewer. The account requires no Google Cloud project IAM role. Set `DRCT_GOOGLE_SHEET_ID` and `DRCT_GOOGLE_SERVICE_ACCOUNT_JSON` in the app server’s environment. Put the credential JSON in the secret environment variable and keep it outside the repository. Restart the app after configuration.

The portal checks the workbook about every 15 seconds while visible. Team roles can view squad and matches. Finance roles can view payments, wallet history and recorded wallet balances. The backend uses Sheets read-only scope and existing role rules. The sheet remains the source for these views. Existing application transactions continue to use the app database.
