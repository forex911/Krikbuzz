# Module 2: auth and roles (10 points)
## Contract
POST /api/auth/signup {email,password,name} -> {"token","user"}
POST /api/auth/login {email,password} -> {"token","user"}
Bearer token auth.
## Rules
- Hash passwords. Roles are fan and admin, checked on the server.
- Ignore any role sent by the client. Seed the admin from env.
## Done when
Tests cover signup, login, bad token, and a sent role being ignored.
