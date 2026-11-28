require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');

const connectDB = require('./config/db');
const User = require('./models/User');
const authRoutes = require('./routes/authRoutes');
const studentRoutes = require('./routes/studentRoutes');
const facultyRoutes = require('./routes/facultyRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/student_portal';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/uploads/certificates', (req, res) => {
  return res.status(403).render('error', {
    title: '403 Forbidden',
    statusCode: 403,
    message: 'Direct access to uploaded certificate files is forbidden.',
    user: req.session ? req.session.user : null
  });
});
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'change_this_session_secret',
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: MONGO_URI,
      ttl: 14 * 24 * 60 * 60
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    }
  })
);

app.use('/', authRoutes);
app.use('/student', studentRoutes);
app.use('/faculty', facultyRoutes);
app.use('/admin', adminRoutes);

app.use((req, res) => {
  res.status(404).render('error', {
    title: '404 Not Found',
    statusCode: 404,
    message: 'The requested portal page could not be found.',
    user: req.session ? req.session.user : null
  });
});

app.use((err, req, res, next) => {
  const statusCode = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
  const message =
    err.message && statusCode < 500
      ? err.message
      : 'An unexpected error occurred while processing your request.';
  res.status(statusCode).render('error', {
    title: `${statusCode} Error`,
    statusCode,
    message,
    user: req.session ? req.session.user : null
  });
});

async function ensureInitialAdmin() {
  const email = (process.env.INITIAL_ADMIN_EMAIL || 'admin@university.edu').trim().toLowerCase();
  const password = process.env.INITIAL_ADMIN_PASSWORD || 'Admin@123';
  const existing = await User.exists({ email });
  if (existing) return;

  await User.create({
    email,
    password,
    role: 'admin',
    isActive: true
  });
}

async function startServer() {
  await connectDB();
  await ensureInitialAdmin();
  app.listen(PORT, () => {
    console.log(`Portal listening on http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = app;
module.exports.ensureInitialAdmin = ensureInitialAdmin;
