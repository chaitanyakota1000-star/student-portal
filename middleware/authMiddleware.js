const User = require('../models/User');

async function isAuthenticated(req, res, next) {
  if (!req.session || !req.session.user || !req.session.user.id) {
    return res.redirect('/login');
  }

  try {
    const dbUser = await User.findById(req.session.user.id).select('role isActive email');
    if (!dbUser || dbUser.isActive === false) {
      return req.session.destroy(() => res.redirect('/login'));
    }

    req.session.user.role = dbUser.role;
    req.session.user.email = dbUser.email;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.redirect('/login');
    }

    if (!allowedRoles.includes(req.session.user.role)) {
      return res.status(403).render('error', {
        title: '403 Forbidden',
        statusCode: 403,
        message: 'Access Denied: You do not have permission to access this portal section.',
        user: req.session.user
      });
    }

    return next();
  };
}

module.exports = {
  isAuthenticated,
  requireRole
};
