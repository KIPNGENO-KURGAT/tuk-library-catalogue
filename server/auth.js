/* ============================================================
   auth.js — password hashing + JWT token helpers
   ============================================================ */

const jwt = require("jsonwebtoken");

// Load the JWT secret securely from the environment.
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing. Check your .env file.");
}
const JWT_EXPIRES = "7d";

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/* Express middleware: requires a valid token in the
   Authorization header (format: "Bearer <token>"). */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const user = token ? verifyToken(token) : null;

  if (!user) {
    return res.status(401).json({ error: "You must be logged in." });
  }
  req.user = user;
  next();
}

/* Express middleware: requires the logged-in user to be an admin. */
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Admin access required." });
    }
    next();
  });
}

module.exports = { signToken, verifyToken, requireAuth, requireAdmin };