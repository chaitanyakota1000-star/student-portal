const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const FacultyProfile = require('../models/FacultyProfile');

function redirectPathForRole(role) {
  if (role === 'student') return '/student/dashboard';
  if (role === 'faculty') return '/faculty/dashboard';
  if (role === 'admin') return '/admin/dashboard';
  return '/login';
}

function getHome(req, res) {
  if (req.session && req.session.user && req.session.user.role) {
    return res.redirect(redirectPathForRole(req.session.user.role));
  }
  return res.redirect('/login');
}

function getLogin(req, res) {
  if (req.session && req.session.user && req.session.user.role) {
    return res.redirect(redirectPathForRole(req.session.user.role));
  }
  return res.render('auth/login', {
    title: 'Sign In • Amrita Student Portal',
    error: null
  });
}

async function postLogin(req, res, next) {
  try {
    const identifier = (req.body.email || req.body.identifier || '').trim();
    const password = req.body.password || '';

    if (!identifier || !password) {
      return res.status(400).render('auth/login', {
        title: 'Sign In • Amrita Student Portal',
        error: 'Please enter your email or roll/employee ID and password.'
      });
    }

    let user = null;
    if (identifier.includes('@')) {
      user = await User.findOne({ email: identifier.toLowerCase() });
    } else {
      const upperCode = identifier.toUpperCase();
      const student = await StudentProfile.findOne({ rollNumber: upperCode }).lean();
      if (student) {
        user = await User.findById(student.user);
      } else {
        const faculty = await FacultyProfile.findOne({ employeeId: upperCode }).lean();
        if (faculty) {
          user = await User.findById(faculty.user);
        }
      }
    }

    if (!user) {
      return res.status(401).render('auth/login', {
        title: 'Sign In • Amrita Student Portal',
        error: 'Invalid credentials.'
      });
    }

    if (user.isActive === false) {
      return res.status(403).render('auth/login', {
        title: 'Sign In • Amrita Student Portal',
        error: 'Your account is currently inactive. Please contact administration.'
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).render('auth/login', {
        title: 'Sign In • Amrita Student Portal',
        error: 'Invalid credentials.'
      });
    }

    let fullName = 'Administrator';
    let code = 'ADMIN';

    if (user.role === 'student') {
      const profile = await StudentProfile.findOne({ user: user._id }).lean();
      if (profile) {
        fullName = profile.fullName;
        code = profile.rollNumber;
      } else {
        fullName = user.email;
        code = 'STUDENT';
      }
    } else if (user.role === 'faculty') {
      const profile = await FacultyProfile.findOne({ user: user._id }).lean();
      if (profile) {
        fullName = profile.fullName;
        code = profile.employeeId;
      } else {
        fullName = user.email;
        code = 'FACULTY';
      }
    }

    return req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.user = {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
        fullName,
        code
      };

      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        return res.redirect(redirectPathForRole(user.role));
      });
    });
  } catch (err) {
    return next(err);
  }
}

function postLogout(req, res, next) {
  if (!req.session) {
    return res.redirect('/login');
  }
  return req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid');
    return res.redirect('/login');
  });
}

module.exports = {
  getHome,
  getLogin,
  postLogin,
  postLogout
};
