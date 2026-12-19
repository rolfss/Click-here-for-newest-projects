const filterButtons = Array.from(document.querySelectorAll('[data-filter]'));
const cards = Array.from(document.querySelectorAll('.project-grid .project-card[data-category]'));
const statusEl = document.getElementById('filter-status');

if (filterButtons.length && cards.length) {
  const applyFilter = (category) => {
    let visible = 0;
    for (const card of cards) {
      const matches = category === 'all' || card.dataset.category === category;
      card.hidden = !matches;
      if (matches) visible++;
    }
    for (const button of filterButtons) {
      const active = button.dataset.filter === category;
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('is-active', active);
    }
    if (statusEl) {
      statusEl.textContent = `Showing ${visible} ${visible === 1 ? 'project' : 'projects'}`;
    }
  };

  for (const button of filterButtons) {
    button.addEventListener('click', () => applyFilter(button.dataset.filter || 'all'));
  }
}
