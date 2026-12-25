# Staff Login - Quick Start Guide

## 🚀 Get Started in 2 Minutes

### Step 1: Open Staff Login Page
```
http://localhost:5173/staff-login
```

### Step 2: Enter Demo Credentials

Pick any of these:

| Username | Password | Role |
|----------|----------|------|
| **prasanna** | prassa@12 | Postman |
| **nuwan** | nuwan@12 | Postmaster |
| **kamal** | kamal@12 | Hub Officer |
| **anura** | anura@12 | Counter Officer |

**Example**: 
- Username: `prasanna`
- Password: `prassa@12`

### Step 3: Click Sign In

You should see: **"Welcome, Prasanna Mendis!"**

---

## ✨ What You'll See

After logging in:

```
┌─────────────────────────────────────┐
│  Welcome, Prasanna Mendis!          │
│  Good to see you again.             │
│  Here's your Staff Dashboard.       │
└─────────────────────────────────────┘

[Profile & Tasks] [Performance & KPI]
```

---

## 🔄 Try All Users

### 1. Prasanna (Postman)
- Username: `prasanna`
- Password: `prassa@12`
- Sees: "Welcome, Prasanna Mendis!"

### 2. Nuwan (Postmaster)  
- Username: `nuwan`
- Password: `nuwan@12`
- Sees: "Welcome, Nuwan Perera!"

### 3. Kamal (Hub Officer)
- Username: `kamal`
- Password: `kamal@12`
- Sees: "Welcome, Kamal Silva!"

### 4. Anura (Counter Officer)
- Username: `anura`
- Password: `anura@12`
- Sees: "Welcome, Anura Jayasena!"

---

## 🧪 Test Scenarios

### ✅ Test 1: Valid Login
1. Go to `/staff-login`
2. Enter `prasanna` / `prassa@12`
3. Click Sign In
4. **Expected**: Redirects to dashboard with personalized message

### ✅ Test 2: Invalid Credentials
1. Go to `/staff-login`
2. Enter `prasanna` / `wrong@password`
3. Click Sign In
4. **Expected**: Error message "Invalid username or password"

### ✅ Test 3: Session Persistence
1. Login as `prasanna`
2. Refresh page (F5)
3. **Expected**: Still logged in, welcome message persists

### ✅ Test 4: Protected Route
1. Clear browser localStorage
2. Go to `http://localhost:5173/staff-dashboard`
3. **Expected**: Redirects to login page

### ✅ Test 5: Logout
1. Login as any user
2. Click "Sign Out" button (top right)
3. **Expected**: Redirects to login page
4. Try to access dashboard directly
5. **Expected**: Again redirected to login

### ✅ Test 6: Multiple Users
1. Login as `prasanna`
2. See "Welcome, Prasanna Mendis!"
3. Logout
4. Login as `kamal`
5. See "Welcome, Kamal Silva!"
6. **Expected**: Names change correctly

---

## 🎯 Key Features to Test

- [ ] **Login Form**
  - Username field accepts input
  - Password field masks input
  - Show/hide password toggle works
  - Demo credentials displayed
  
- [ ] **Authentication**
  - Valid credentials → login succeeds
  - Invalid credentials → error shown
  - Empty fields → error shown
  
- [ ] **Dashboard**
  - Welcome message displays
  - Shows correct user name
  - Shows "Good to see you again"
  - Profile & Tasks tab works
  - Performance & KPI tab works

- [ ] **Session**
  - Persists on refresh
  - Works when navigating pages
  - Clear on logout
  
- [ ] **Security**
  - Direct URL without token → redirected to login
  - Logout clears session
  - Each user sees only their data

---

## 🔧 Troubleshooting

### "Invalid username or password" Error
**Check:**
- Username is lowercase (case-sensitive)
- Password is exactly as shown above
- No extra spaces before/after

**Example (WRONG):**
```
Username: Prasanna  ← Should be: prasanna
Password: Prassa@12 ← Should be: prassa@12
```

### Not Redirecting After Login
**Try:**
- Hard refresh (Ctrl+Shift+R)
- Clear browser cache
- Check browser console for errors
- Ensure backend is running

### Cannot Access Staff Dashboard
**Check:**
- Are you logged in? (check URL is `/staff-dashboard`)
- Did you logout? (need to login again)
- Did you clear localStorage? (login again)

### Backend Error / API Not Responding
**Try:**
- Restart backend: `python -m uvicorn app.main:app --reload`
- Check port 8000 is accessible
- Verify MongoDB is running

---

## 📊 Browser DevTools Checks

### Check Token in Storage
1. Open DevTools (F12)
2. Go to Application → Local Storage
3. Look for `staff_auth_token`
4. When logged in: token should be present
5. After logout: token should be gone

### Check Network Requests
1. Open DevTools (F12)
2. Go to Network tab
3. Perform login
4. Look for `POST /api/auth/login`
5. Response should contain `token` and `user`

### Check Console
1. Open DevTools (F12)
2. Go to Console tab
3. Should see no red errors
4. May see informational logs

---

## ✅ Test Results Format

When testing, record results like this:

```
TEST: Valid Login as Prasanna
✅ PASS - Logged in successfully
✅ PASS - Welcome message displayed
✅ PASS - Correct name shown (Prasanna Mendis)
✅ PASS - Dashboard content loaded
✅ PASS - Profile tab works

TEST: Logout
✅ PASS - Logout button clicked
✅ PASS - Redirected to login page
✅ PASS - Token cleared from localStorage
✅ PASS - Cannot access dashboard directly
```

---

## 🎓 What Happens Behind the Scenes

### On Login Click:
```
1. Frontend sends username/password to backend
2. Backend validates against stored hash
3. Backend returns JWT token
4. Frontend saves token to localStorage
5. Frontend redirects to dashboard
```

### On Page Load:
```
1. Frontend checks localStorage for token
2. If token exists:
   - Load dashboard directly
   - Retrieve user name from localStorage
   - Show welcome message
3. If no token:
   - Redirect to login page
```

### On Logout Click:
```
1. Clear token from localStorage
2. Clear user data from localStorage
3. Redirect to login page
```

---

## 📱 Mobile Testing

### Responsive Design
- Login page works on mobile
- Form fields accessible
- Sign In button clickable
- Error messages readable

**Test on mobile:**
```
1. Open http://localhost:5173/staff-login on mobile
2. Fill in credentials
3. Login should work
4. Dashboard should adapt to mobile size
```

---

## ⏱️ Expected Timings

- **Page Load**: < 1 second
- **Login Processing**: 1-2 seconds
- **Dashboard Display**: < 1 second
- **Logout**: < 1 second
- **Page Navigation**: < 500ms

---

## 🎉 Success Indicators

After login, you'll know it worked when:

✅ Redirects to `/staff-dashboard`  
✅ See "Welcome, [Name]!" message  
✅ See "Good to see you again" text  
✅ Dashboard loads without errors  
✅ Can see Profile & Tasks tab  
✅ Can see Performance & KPI tab  
✅ Sign Out button is visible  
✅ No console errors (F12)  

---

## 📞 Need Help?

### Check These Files
- **Login Page**: `frontend/src/admin/pages/StaffLogin.jsx`
- **Backend Auth**: `backend/app/routers/auth.py`
- **Routes**: `frontend/src/App.jsx`

### Common Issues & Solutions
1. **Login not working** → Check if backend is running
2. **Welcome message not showing** → Hard refresh browser
3. **Logout not working** → Clear localStorage manually
4. **Can't access dashboard** → Ensure you're logged in

---

## 🚀 Ready to Test?

1. ✅ Backend running on port 8000
2. ✅ Frontend running on port 5173
3. ✅ Go to: http://localhost:5173/staff-login
4. ✅ Enter credentials above
5. ✅ Click Sign In
6. ✅ You're in!

**Happy Testing! 🎉**

---

**Last Updated**: December 25, 2024  
**Status**: Ready for Testing  
**Version**: 1.0
