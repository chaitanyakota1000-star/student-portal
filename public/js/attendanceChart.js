document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('attendancePieChart');
  const chartData = window.__ATTENDANCE_CHART_DATA__;

  if (!canvas || !chartData || typeof Chart === 'undefined') return;

  const pctEl = document.getElementById('chartCenterPct');
  const labelEl = document.getElementById('chartCenterLabel');
  const presentValEl = document.getElementById('chartPresentVal');
  const absentValEl = document.getElementById('chartAbsentVal');
  const overallBtn = document.getElementById('overallChartBtn');
  const subjectBtns = document.querySelectorAll('[data-course-key]');

  function getSliceColor(pct) {
    return pct >= 75 ? '#10b981' : '#ef4444';
  }

  const initial = chartData.overall;
  const chart = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: ['Present', 'Absent'],
      datasets: [
        {
          data: [initial.present, initial.absent],
          backgroundColor: [getSliceColor(initial.percentage), '#f43f5e'],
          borderWidth: 2,
          borderColor: '#ffffff',
          hoverOffset: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const val = ctx.raw || 0;
              const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
              return `${ctx.label}: ${val} (${pct}%)`;
            }
          }
        }
      }
    }
  });

  function selectDataset(key) {
    const item = key === 'overall' ? chartData.overall : chartData.subjects[key];
    if (!item) return;

    chart.data.datasets[0].data = [item.present, item.absent];
    chart.data.datasets[0].backgroundColor = [getSliceColor(item.percentage), '#f43f5e'];
    chart.update();

    if (pctEl) {
      pctEl.textContent = `${item.percentage.toFixed(1)}%`;
      pctEl.classList.toggle('danger', item.percentage < 75);
    }
    if (labelEl) {
      labelEl.textContent = key === 'overall' ? 'Overall Present' : item.courseName;
    }
    if (presentValEl) {
      presentValEl.textContent = `${item.present} / ${item.total}`;
    }
    if (absentValEl) {
      absentValEl.textContent = `${item.absent} (${item.absentPercentage.toFixed(1)}%)`;
    }

    if (overallBtn) {
      overallBtn.classList.toggle('btn-primary', key === 'overall');
      overallBtn.classList.toggle('btn-secondary', key !== 'overall');
    }

    subjectBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-course-key') === key);
    });
  }

  if (overallBtn) {
    overallBtn.addEventListener('click', () => selectDataset('overall'));
  }

  subjectBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-course-key');
      selectDataset(key);
    });
  });
});
