document.addEventListener('DOMContentLoaded', () => {
  const menuBtn = document.getElementById('menuToggle');
  const sidebar = document.getElementById('portalSidebar');
  const backdrop = document.getElementById('drawerBackdrop');

  if (!menuBtn || !sidebar || !backdrop) return;

  function closeDrawer() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
  }

  function toggleDrawer() {
    sidebar.classList.toggle('open');
    backdrop.classList.toggle('open');
  }

  menuBtn.addEventListener('click', toggleDrawer);
  backdrop.addEventListener('click', closeDrawer);

  sidebar.querySelectorAll('.nav-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (window.innerWidth <= 960) {
        closeDrawer();
      }
    });
  });
});
