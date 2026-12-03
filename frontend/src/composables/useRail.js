import { onMounted, onUnmounted, ref } from 'vue';

/** 横滑列表的滚动指示、拖拽与滚轮横向映射。 */
export function useRail() {
  const railRef = ref(null);
  const prevHidden = ref(true);
  const nextHidden = ref(true);
  let drag = { active: false, moved: false, startX: 0, startScroll: 0 };

  function updateRailNav() {
    const rail = railRef.value;
    if (!rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    prevHidden.value = rail.scrollLeft <= 2;
    nextHidden.value = rail.scrollLeft >= max - 2;
  }

  function scrollRail(direction) {
    const rail = railRef.value;
    if (!rail) return;
    const step = (rail.querySelector('.rail-card')?.getBoundingClientRect().width || 184) + 16;
    rail.scrollBy({ left: step * 2 * direction, behavior: 'smooth' });
  }

  function onRailWheel(event) {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const rail = railRef.value;
    if (!rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    if ((rail.scrollLeft <= 0 && event.deltaY < 0) || (rail.scrollLeft >= max - 1 && event.deltaY > 0)) return;
    event.preventDefault();
    rail.scrollLeft += event.deltaY;
  }

  function onRailPointerDown(event) {
    if (event.target.closest('button')) return;
    drag = { active: true, moved: false, startX: event.clientX, startScroll: railRef.value?.scrollLeft || 0 };
  }

  function onRailPointerMove(event) {
    if (!drag.active || !railRef.value) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 4) {
      drag.moved = true;
      railRef.value.scrollLeft = drag.startScroll - delta;
    }
  }

  function onRailPointerUp() {
    drag.active = false;
  }

  function onRailClickCapture(event) {
    if (!drag.moved) return;
    event.preventDefault();
    event.stopPropagation();
    drag.moved = false;
  }

  onMounted(() => railRef.value?.addEventListener('wheel', onRailWheel, { passive: false }));
  onUnmounted(() => railRef.value?.removeEventListener('wheel', onRailWheel));

  return {
    railRef,
    prevHidden,
    nextHidden,
    updateRailNav,
    scrollRail,
    onRailPointerDown,
    onRailPointerMove,
    onRailPointerUp,
    onRailClickCapture,
  };
}
