# Mobile App (Expo)

## Run

1. Start backend API in `backend/`:

```powershell
npm start
```

2. Set API URL for Expo (inside `mobile/`):

```powershell
$env:EXPO_PUBLIC_API_BASE_URL='http://127.0.0.1:4000'
```

If using a physical phone, replace `127.0.0.1` with your computer LAN IP.

3. Start Expo:

```powershell
npm start
```

## Current Screen

- Item list (`GET /items`)
- Add item form (`POST /items`)
- Manual refresh button
