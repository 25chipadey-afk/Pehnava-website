import { stylingBag, type BagEntry } from './bag';
import {
  BODY_COUNT,
  FEEL_BALANCED,
  LOOK_COUNT,
  computeClassicPose,
  computeClassicUnit,
  computeDesktopMomentumTarget,
  computeFrameHeight,
  computeMobileSwipeTarget,
  computeRingPose,
  computeRingRank,
  computeRingUnit,
  computeStageMetrics,
  createClassicBodyState,
  createWheelGestureState,
  detectFootOffsetFromAlpha,
  processWheelStep,
  shortestLoopDelta,
  shouldCullOffscreen,
  stepClassicBody,
  stepRingSpring,
  wrapMod,
  type BodyPose,
  type ClassicBodyState,
  type RunwayMode,
  type WheelGestureState,
} from './carousel-math';

interface BodySlot {
  el: HTMLElement;
  hit: HTMLButtonElement | null;
  lookIndex: number;
  bodyIndex: number;
  w: number;
  lastBlur: number;
  classic: ClassicBodyState;
}

interface VariantRecord {
  id: number;
  a: boolean;
  o: string[];
}

interface VelocitySample {
  x: number;
  time: number;
}

const SHEET_TOKENS = [
  '--rw-panel',
  '--rw-text',
  '--rw-muted',
  '--rw-line',
  '--rw-accent',
  '--rw-on-accent',
  '--rw-btn-bg',
  '--rw-btn-fg',
  '--rw-btn-radius',
  '--rw-pill-radius',
  '--rw-bar-r',
  '--rw-thumb-radius',
  '--rw-pt-size',
  '--rw-price',
  '--rw-opt',
  '--rw-ease',
  '--rw-ease-sheet',
  '--rw-ease-spring',
] as const;

export class RunwaySection extends HTMLElement {
  private stage!: HTMLElement;
  private actorsEl!: HTMLElement;
  private heroes: HTMLElement[] = [];
  private ticks: HTMLButtonElement[] = [];
  private panels: HTMLElement[] = [];
  private panelEl!: HTMLElement;
  private piecesLabel: HTMLElement | null = null;
  private liveEl: HTMLElement | null = null;
  private autoBtn: HTMLButtonElement | null = null;
  private cursorEl: HTMLElement | null = null;
  private lbEl: HTMLElement | null = null;
  private lbStage: HTMLElement | null = null;
  private lbKicker: HTMLElement | null = null;
  private lbName: HTMLElement | null = null;
  private lbClose: HTMLButtonElement | null = null;

  private bodies: BodySlot[] = [];
  private variantsByPicker = new WeakMap<HTMLElement, VariantRecord[]>();
  private cardByPicker = new WeakMap<HTMLElement, HTMLElement>();

  // State
  private index = 0;
  private target = 0;
  private cur = 0;
  private vel = 0;
  private mode: RunwayMode = 'ring';
  private mobile = false;
  private reducedMotion = false;
  private blurEnabled = true;
  private autoplayEnabled = true;
  private speed = 5000;
  private playing = false;
  private visible = true;
  private still = false;
  private panelHover = false;
  private engaged = false;
  private zoomed = false;
  private dragging = false;
  private suppressClickUntil = 0;

  // Dimensions
  private stageW = 0;
  private stageH = 0;
  private unit = 200;
  private lastWinW = 0;
  private latchedMobileVh = 0;

  // Timers & Observers
  private rafId: number | null = null;
  private measureRafId: number | null = null;
  private lastFrameTime = 0;
  private autoplayTimer: number | null = null;
  private resizeTimer: number | null = null;
  private wheelState: WheelGestureState = createWheelGestureState();
  private lbCleanupTimer: number | null = null;
  private lbActiveModel: HTMLElement | null = null;

  private visObserver: IntersectionObserver | null = null;
  private revealObserver: IntersectionObserver | null = null;
  private stageResizeObserver: ResizeObserver | null = null;

  // Pointer drag state
  private dragPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartTarget = 0;
  private dragAbandoned = false;
  private dragSamples: VelocitySample[] = [];

  // Custom cursor state
  private cursorActive = false;
  private cursorX = 0;
  private cursorY = 0;
  private cursorTx = 0;
  private cursorTy = 0;
  private cursorRafId: number | null = null;

  // Mobile sheet portal
  private sheetHost: HTMLElement | null = null;
  private activeSheetCard: HTMLElement | null = null;
  private unsubscribeBag: (() => void) | null = null;

  // Bound listeners for cleanup
  private onResizeBound = () => this.handleWindowResize();
  private onWindowBlurBound = () => this.cancelActiveDrag();
  private onVisChangeBound = () => this.handleVisibilityChange();
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onDocumentKeyDownBound = (e: KeyboardEvent) => this.handleDocumentKeyDown(e);
  private onClickBound = (e: MouseEvent) => this.handleSectionClick(e);
  private onClickCaptureBound = (e: MouseEvent) => this.handleClickCapture(e);
  private onChangeBound = (e: Event) => this.handleChange(e);
  private onPointerDownBound = (e: PointerEvent) => this.handleStagePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handleStagePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handleStagePointerUp(e);
  private onStagePointerLeaveBound = () => this.handleStagePointerLeave();
  private onStageWheelBound = (e: WheelEvent) => this.handleStageWheel(e);
  private onPanelPointerEnterBound = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.panelHover = true;
      if (this.playing) {
        this.classList.add('is-hover-paused');
        if (this.autoplayTimer !== null) {
          window.clearTimeout(this.autoplayTimer);
          this.autoplayTimer = null;
        }
      }
    }
  };
  private onPanelPointerLeaveBound = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.panelHover = false;
      this.classList.remove('is-hover-paused');
      if (this.playing && !this.engaged) this.restartAutoplay();
    }
  };
  private onPanelPointerOverBound = (e: PointerEvent) => this.handlePanelPointerOver(e);
  private onPanelPointerOutBound = (e: PointerEvent) => this.handlePanelPointerOut(e);

  connectedCallback(): void {
    if (this.dataset.rwMounted === '1') return;
    this.dataset.rwMounted = '1';

    this.stage = this.querySelector<HTMLElement>('[data-rw-stage]')!;
    this.actorsEl = this.querySelector<HTMLElement>('[data-rw-actors]')!;
    this.heroes = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-hero]'));
    this.ticks = Array.from(this.querySelectorAll<HTMLButtonElement>('[data-rw-tick]'));
    this.panels = Array.from(this.querySelectorAll<HTMLElement>('[data-rw-panel]'));
    this.panelEl = this.querySelector<HTMLElement>('.rw__panel')!;
    this.piecesLabel = this.querySelector<HTMLElement>('[data-rw-pieces]');
    this.liveEl = this.querySelector<HTMLElement>('[data-rw-live]');
    this.autoBtn = this.querySelector<HTMLButtonElement>('[data-rw-auto]');
    this.cursorEl = this.querySelector<HTMLElement>('[data-rw-cursor]');
    this.lbEl = this.querySelector<HTMLElement>('[data-rw-lb]');
    this.lbStage = this.querySelector<HTMLElement>('[data-rw-lb-stage]');
    this.lbKicker = this.querySelector<HTMLElement>('[data-rw-lb-kicker]');
    this.lbName = this.querySelector<HTMLElement>('[data-rw-lb-name]');
    this.lbClose = this.querySelector<HTMLButtonElement>('[data-rw-zoom-close]');
    if (this.lbClose) this.lbClose.tabIndex = -1;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.blurEnabled = this.dataset.blur !== 'false';
    this.autoplayEnabled = this.dataset.autoplay === 'true';
    this.speed = Math.max(1000, Number(this.dataset.speed) || 5000);
    this.lastWinW = window.innerWidth;
    this.latchedMobileVh = window.innerHeight;

    this.setupBodies();
    this.setupPickers();
    this.setupImages();
    this.probeAllFeet();
    this.setupCursor();
    this.bindEvents();
    this.unsubscribeBag = stylingBag.subscribe((entries) => this.syncBagState(entries));

    const startOffset = this.reducedMotion ? 0 : 1.15;
    this.target = 0;
    this.cur = -startOffset;
    this.vel = 0;
    this.bodies.forEach((b) => {
      b.classic = createClassicBodyState(b.bodyIndex, this.target, startOffset, BODY_COUNT);
    });

    this.measure();
    this.setIndex(0, true);
    this.setupReveal();
    this.setupObservers();

    if (this.reducedMotion) {
      this.cur = 0;
      this.setStill(true);
      this.renderAll();
    } else {
      this.setStill(false);
      this.renderAll();
      this.kick();
    }

    const designMode = Boolean((window as unknown as { Shopify?: { designMode?: boolean } }).Shopify?.designMode);
    if (designMode) {
      this.classList.add('rw--design');
    } else if (this.autoplayEnabled && !this.reducedMotion) {
      this.play(true);
    }
  }

  disconnectedCallback(): void {
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.measureRafId !== null) {
      window.cancelAnimationFrame(this.measureRafId);
      this.measureRafId = null;
    }
    if (this.cursorRafId !== null) window.cancelAnimationFrame(this.cursorRafId);
    if (this.autoplayTimer !== null) window.clearTimeout(this.autoplayTimer);
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    if (this.lbCleanupTimer !== null) window.clearTimeout(this.lbCleanupTimer);

    this.visObserver?.disconnect();
    this.revealObserver?.disconnect();
    this.stageResizeObserver?.disconnect();

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    document.removeEventListener('visibilitychange', this.onVisChangeBound);
    document.removeEventListener('keydown', this.onDocumentKeyDownBound);
    this.removeEventListener('keydown', this.onKeyDownBound);
    this.removeEventListener('click', this.onClickBound);
    this.removeEventListener('click', this.onClickCaptureBound, true);
    this.removeEventListener('change', this.onChangeBound);
    this.unsubscribeBag?.();
    this.unsubscribeBag = null;

    this.stage?.removeEventListener('pointerdown', this.onPointerDownBound);
    this.stage?.removeEventListener('pointermove', this.onPointerMoveBound);
    this.stage?.removeEventListener('pointerup', this.onPointerUpBound);
    this.stage?.removeEventListener('pointercancel', this.onPointerUpBound);
    this.stage?.removeEventListener('pointerleave', this.onStagePointerLeaveBound);
    this.stage?.removeEventListener('wheel', this.onStageWheelBound);

    this.panelEl?.removeEventListener('pointerenter', this.onPanelPointerEnterBound);
    this.panelEl?.removeEventListener('pointerleave', this.onPanelPointerLeaveBound);
    this.panelEl?.removeEventListener('pointerover', this.onPanelPointerOverBound);
    this.panelEl?.removeEventListener('pointerout', this.onPanelPointerOutBound);

    this.dockAllPickers();
    this.sheetHost?.remove();
    this.sheetHost = null;
  }

  private setupBodies(): void {
    const originals = Array.from(this.actorsEl.querySelectorAll<HTMLElement>('[data-rw-model]'));
    for (let i = 0; i < originals.length; i++) {
      const clone = originals[i].cloneNode(true) as HTMLElement;
      clone.setAttribute('data-rw-clone', '');
      clone.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
        img.loading = 'lazy';
      });
      this.actorsEl.appendChild(clone);
    }

    const allModels = Array.from(this.actorsEl.querySelectorAll<HTMLElement>('[data-rw-model]'));
    this.bodies = allModels.map((el, bodyIndex) => {
      const lookIndex = wrapMod(Number(el.dataset.index) || bodyIndex, LOOK_COUNT);
      return {
        el,
        hit: el.querySelector<HTMLButtonElement>('.rw__hit'),
        lookIndex,
        bodyIndex,
        w: 315,
        lastBlur: -1,
        classic: createClassicBodyState(bodyIndex, 0, 0, BODY_COUNT),
      };
    });
  }

  private setupPickers(): void {
    this.querySelectorAll<HTMLElement>('[data-rw-card]').forEach((card) => {
      const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
      if (addBtn && !addBtn.dataset.addLabel) {
        addBtn.dataset.addLabel = addBtn.getAttribute('aria-label') || '';
      }
      const picker = card.querySelector<HTMLElement>('[data-rw-picker]');
      if (!picker) return;
      this.cardByPicker.set(picker, card);
      const script = picker.querySelector<HTMLScriptElement>('script[data-rw-variants]');
      if (script?.textContent) {
        try {
          const parsed = JSON.parse(script.textContent) as VariantRecord[];
          this.variantsByPicker.set(picker, parsed);
        } catch {
          this.variantsByPicker.set(picker, []);
        }
      }
      this.syncPickerSelection(card, picker, true);
    });
  }

  public closeOverlays(): void {
    if (this.zoomed) this.closePopup(false);
    this.closeAllPickers(false);
  }

  private syncBagState(entries: BagEntry[]): void {
    const inBagIds = new Set<number>(entries.map((e) => e.id));
    this.panels.forEach((panel) => {
      const cards = Array.from(panel.querySelectorAll<HTMLElement>('[data-rw-card]'));
      for (const card of cards) {
        const picker = this.getPickerForCard(card);
        const variants = picker ? this.variantsByPicker.get(picker) ?? [] : [];
        const directId = Number(card.dataset.variantId);
        const hasInBag =
          (Number.isSafeInteger(directId) && directId > 0 && inBagIds.has(directId)) ||
          variants.some((v) => inBagIds.has(v.id));

        if (hasInBag && !card.classList.contains('is-added')) {
          this.markCardAdded(card);
        } else if (!hasInBag && card.classList.contains('is-added')) {
          this.unmarkCardAdded(card);
        }
      }
      this.checkPanelComplete(panel);
    });
  }

  private setupImages(): void {
    this.querySelectorAll<HTMLImageElement>('[data-model-image]').forEach((img) => {
      this.decodeModelImage(img);
    });
  }

  private decodeModelImage(img: HTMLImageElement): void {
    const markDecoded = () => {
      img.classList.add('is-decoded');
    };
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode().then(markDecoded, markDecoded);
      } else {
        markDecoded();
      }
      return;
    }
    if (typeof img.decode === 'function') {
      img.decode().then(markDecoded, () => {
        if (img.naturalWidth > 0) {
          markDecoded();
        } else {
          img.addEventListener('load', markDecoded, { once: true });
        }
      });
    } else {
      img.addEventListener('load', markDecoded, { once: true });
    }
  }

  private probeAllFeet(): void {
    this.heroes.forEach((hero, lookIndex) => {
      const probeUrl = hero.dataset.probe;
      if (!probeUrl) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = 48;
          const aspect = img.naturalHeight > 0 && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 16 / 9;
          const h = Math.max(1, Math.round(w * aspect));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          const foot = detectFootOffsetFromAlpha(data, w, h);
          const val = foot.toFixed(4);
          hero.style.setProperty('--rw-foot', val);
          this.bodies.forEach((b) => {
            if (b.lookIndex === lookIndex) {
              b.el.style.setProperty('--rw-foot', val);
            }
          });
        } catch {
          // Silently keep 0 if canvas is tainted
        }
      };
      img.src = probeUrl;
    });
  }

  private setupCursor(): void {
    if (!this.cursorEl) return;
    const fineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!fineHover) {
      this.cursorEl.remove();
      this.cursorEl = null;
      return;
    }
    this.classList.add('rw--cursor');
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResizeBound, { passive: true });
    window.addEventListener('blur', this.onWindowBlurBound);
    document.addEventListener('visibilitychange', this.onVisChangeBound);
    document.addEventListener('keydown', this.onDocumentKeyDownBound);
    this.addEventListener('keydown', this.onKeyDownBound);
    this.addEventListener('click', this.onClickBound);
    this.addEventListener('click', this.onClickCaptureBound, true);
    this.addEventListener('change', this.onChangeBound);

    this.stage.addEventListener('pointerdown', this.onPointerDownBound);
    this.stage.addEventListener('pointermove', this.onPointerMoveBound);
    this.stage.addEventListener('pointerup', this.onPointerUpBound);
    this.stage.addEventListener('pointercancel', this.onPointerUpBound);
    this.stage.addEventListener('pointerleave', this.onStagePointerLeaveBound);
    this.stage.addEventListener('wheel', this.onStageWheelBound, { passive: false });

    this.panelEl.addEventListener('pointerenter', this.onPanelPointerEnterBound);
    this.panelEl.addEventListener('pointerleave', this.onPanelPointerLeaveBound);
    this.panelEl.addEventListener('pointerover', this.onPanelPointerOverBound);
    this.panelEl.addEventListener('pointerout', this.onPanelPointerOutBound);
  }

  private setupReveal(): void {
    this.classList.add('rw--js');
    if (this.reducedMotion) {
      this.classList.add('is-revealed');
      return;
    }
    if ('IntersectionObserver' in window) {
      this.revealObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            this.revealObserver?.disconnect();
            this.revealObserver = null;
            window.requestAnimationFrame(() => {
              window.requestAnimationFrame(() => {
                this.classList.add('is-revealed');
              });
            });
          }
        },
        { threshold: 0, rootMargin: '0px 0px -22% 0px' },
      );
      this.revealObserver.observe(this);
    } else {
      this.classList.add('is-revealed');
    }
  }

  private setupObservers(): void {
    if ('IntersectionObserver' in window) {
      this.visObserver = new IntersectionObserver(
        (entries) => {
          this.visible = entries.some((e) => e.isIntersecting);
          if (this.visible) {
            this.kick();
          }
        },
        { threshold: 0 },
      );
      this.visObserver.observe(this);
    }

    if ('ResizeObserver' in window) {
      this.stageResizeObserver = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) {
          const { width, height } = entry.contentRect;
          if (Math.abs(width - this.stageW) < 0.5 && Math.abs(height - this.stageH) < 0.5) {
            return;
          }
        }
        if (this.measureRafId !== null) return;
        this.measureRafId = window.requestAnimationFrame(() => {
          this.measureRafId = null;
          if (!this.isConnected) return;
          this.measure();
        });
      });
      this.stageResizeObserver.observe(this.stage);
    }
  }

  private handleWindowResize(): void {
    if (this.resizeTimer !== null) {
      window.clearTimeout(this.resizeTimer);
    }
    this.resizeTimer = window.setTimeout(() => {
      this.resizeTimer = null;
      this.measure();
    }, 120);
  }

  private handleVisibilityChange(): void {
    if (!document.hidden) {
      this.lastFrameTime = 0;
      this.kick();
      if (this.playing && !this.engaged && !this.panelHover) {
        this.restartAutoplay();
      }
    }
  }

  private measureHeaderHeight(): number {
    const selectors =
      '.shopify-section-group-header-group, #shopify-section-header, #shopify-section-announcement-bar';
    let sum = 0;
    document.querySelectorAll<HTMLElement>(selectors).forEach((el) => {
      if (el.contains(this)) return;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      sum += el.getBoundingClientRect().height;
    });
    return sum;
  }

  private measure(): void {
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const wasMobile = this.mobile;
    this.mobile = winW <= 749;

    if (winW !== this.lastWinW || Math.abs(winH - this.latchedMobileVh) >= 160) {
      this.lastWinW = winW;
      this.latchedMobileVh = winH;
    }

    if (wasMobile && !this.mobile) {
      this.dockAllPickers();
    }

    const headerHeight = this.measureHeaderHeight();
    const mobileHeightVh = Number(this.dataset.mheightVh) || 109;
    const frameH = computeFrameHeight({
      mobile: this.mobile,
      innerHeight: winH,
      latchedMobileVh: this.latchedMobileVh,
      headerHeight,
      mobileHeightVh,
    });
    const nextFrameH = `${Math.round(frameH)}px`;
    if (this.style.getPropertyValue('--rw-frame-h') !== nextFrameH) {
      this.style.setProperty('--rw-frame-h', nextFrameH);
    }

    const prevMode = this.mode;
    const desired = this.mobile ? this.dataset.mstyle || 'classic' : this.dataset.style || 'ring';
    this.mode = desired === 'classic' ? 'classic' : 'ring';

    const rect = this.stage.getBoundingClientRect();
    this.stageW = rect.width;
    this.stageH = rect.height;

    const metrics = computeStageMetrics({
      mode: this.mode,
      mobile: this.mobile,
      stageWidth: this.stageW,
      stageHeight: this.stageH,
    });

    this.style.setProperty('--rw-fs', String(metrics.fs));
    this.style.setProperty('--rw-ax', `${metrics.axPct.toFixed(2)}%`);
    this.stage.style.setProperty('--rw-model-h', `${metrics.modelH}px`);
    this.stage.style.setProperty('--rw-hx', `${metrics.hx}px`);
    this.stage.style.setProperty('--rw-hy', `${metrics.hy}px`);

    this.unit =
      this.mode === 'ring'
        ? computeRingUnit(this.stageW, this.mobile)
        : computeClassicUnit(this.stageW, this.mobile);

    this.bodies.forEach((b) => {
      const ow = b.el.offsetWidth;
      b.w = ow > 0 ? ow : metrics.modelH * 0.5625;
      if (prevMode !== this.mode) {
        b.classic = createClassicBodyState(b.bodyIndex, this.target, 0, BODY_COUNT);
      }
    });

    if (this.zoomed && this.lbActiveModel && this.lbStage) {
      this.sizePopupModel(this.lbActiveModel);
    }

    this.renderAll();
  }

  private setStill(value: boolean): void {
    if (this.still === value) return;
    this.still = value;
    this.classList.toggle('rw--still', value);
  }

  private kick(): void {
    if (this.rafId !== null || !this.visible || document.hidden) return;
    this.lastFrameTime = 0;
    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  private tick(ts: number): void {
    this.rafId = null;
    if (!this.visible || document.hidden) return;

    const dt = this.lastFrameTime === 0 ? 1 / 60 : Math.min(0.034, (ts - this.lastFrameTime) / 1000);
    this.lastFrameTime = ts;

    let allSettled = true;

    if (this.reducedMotion) {
      this.cur = this.target;
      this.vel = 0;
      this.bodies.forEach((b) => {
        const goal = wrapMod(b.bodyIndex - this.target, BODY_COUNT);
        b.classic.goal = goal;
        b.classic.g = goal;
        b.classic.x = goal;
        b.classic.vel = 0;
        b.classic.trip = false;
      });
    } else if (this.mode === 'ring') {
      const next = stepRingSpring({ cur: this.cur, vel: this.vel }, this.target, dt, FEEL_BALANCED);
      this.cur = next.cur;
      this.vel = next.vel;
      allSettled = next.settled;
    } else {
      for (const b of this.bodies) {
        const res = stepClassicBody(
          b.classic,
          b.bodyIndex,
          this.target,
          dt,
          this.dragging,
          FEEL_BALANCED,
          BODY_COUNT,
        );
        if (!res.settled) allSettled = false;
      }
      this.cur = this.target;
      this.vel = 0;
    }

    if (allSettled && !this.dragging) {
      this.setStill(true);
      this.renderAll();
      return;
    }

    this.setStill(false);
    this.renderAll();
    this.rafId = window.requestAnimationFrame((nextTs) => this.tick(nextTs));
  }

  private renderAll(): void {
    if (this.stageW <= 0 || this.stageH <= 0) return;

    for (const b of this.bodies) {
      const pose: BodyPose =
        this.mode === 'ring'
          ? computeRingPose({
              bodyIndex: b.bodyIndex,
              cur: this.cur,
              stageWidth: this.stageW,
              stageHeight: this.stageH,
              mobile: this.mobile,
              still: this.still,
              blurEnabled: this.blurEnabled,
              bodyCount: BODY_COUNT,
            })
          : computeClassicPose({
              body: b.classic,
              stageWidth: this.stageW,
              mobile: this.mobile,
              still: this.still,
              blurEnabled: this.blurEnabled,
            });

      this.put(b, pose);
    }
  }

  private put(s: BodySlot, pose: BodyPose): void {
    let opacity = pose.opacity;
    if (shouldCullOffscreen(pose.x, s.w, pose.scale, this.stageW)) {
      opacity = 0;
    }

    const style = s.el.style;
    style.transform = `translate3d(${pose.x.toFixed(2)}px, ${(-pose.bottom).toFixed(2)}px, 0) translateX(-50%) scale(${pose.scale.toFixed(4)})`;
    style.opacity = opacity.toFixed(3);
    style.zIndex = String(pose.z);
    const hidden = opacity < 0.01;
    style.visibility = hidden ? 'hidden' : 'visible';
    style.pointerEvents = opacity < 0.5 ? 'none' : 'auto';

    const roundedBlur = hidden ? 0 : Math.round(pose.blur * 10) / 10;
    if (roundedBlur !== s.lastBlur) {
      s.lastBlur = roundedBlur;
      if (roundedBlur <= 0.05) {
        style.removeProperty('filter');
      } else {
        style.filter = `blur(${roundedBlur.toFixed(1)}px)`;
      }
    }
  }

  private updateBodyA11y(): void {
    const roundedTarget = Math.round(this.target);
    for (const b of this.bodies) {
      const rank =
        this.mode === 'ring'
          ? computeRingRank(b.bodyIndex, roundedTarget, BODY_COUNT)
          : wrapMod(b.bodyIndex - roundedTarget, BODY_COUNT);

      const accessible =
        this.mode === 'ring'
          ? rank !== 0 && Math.abs(rank) <= 2
          : rank !== 0 && rank <= 3;

      if (accessible) {
        b.el.removeAttribute('aria-hidden');
        if (b.hit) {
          b.hit.tabIndex = 0;
          b.hit.setAttribute('aria-hidden', 'false');
        }
      } else {
        b.el.setAttribute('aria-hidden', 'true');
        if (b.hit) {
          b.hit.tabIndex = -1;
          b.hit.setAttribute('aria-hidden', 'true');
        }
      }
    }
  }

  private setIndex(nextIndex: number, silent = false): void {
    const prevIndex = this.index;
    const normalized = wrapMod(nextIndex, LOOK_COUNT);
    const changed = normalized !== prevIndex;

    if (!silent) {
      if (this.zoomed) this.closePopup(false);
      this.closeAllPickers(false);
    }

    this.index = normalized;

    this.updateBodyA11y();
    this.style.setProperty('--rw-progress', ((normalized + 1) / LOOK_COUNT).toFixed(3));

    if (!changed && !silent) {
      this.kick();
      return;
    }

    // Heroes toggle
    this.heroes.forEach((hero, idx) => {
      const isActive = idx === normalized;
      hero.classList.toggle('is-on', isActive);
      hero.classList.toggle('was', !silent && idx === prevIndex && idx !== normalized);
      if (isActive) {
        hero.removeAttribute('aria-hidden');
      } else {
        hero.setAttribute('aria-hidden', 'true');
      }
      const zoomBtn = hero.querySelector<HTMLButtonElement>('[data-rw-zoom]');
      if (zoomBtn) {
        zoomBtn.tabIndex = isActive ? 0 : -1;
      }
    });

    // Ticks update
    this.ticks.forEach((tick, idx) => {
      tick.setAttribute('aria-current', idx === normalized ? 'true' : 'false');
      tick.classList.toggle('is-past', idx < normalized);
    });

    // Panel swap
    const activePanel = this.panels[normalized];
    if (!silent) {
      this.panels.forEach((p, idx) => {
        p.hidden = idx !== normalized;
        p.classList.remove('is-in');
      });
      if (activePanel) {
        void activePanel.offsetWidth;
        activePanel.classList.add('is-in');
      }
    } else {
      this.panels.forEach((p, idx) => {
        p.hidden = idx !== normalized;
      });
    }

    // Pieces label from template
    const tpl = activePanel?.querySelector<HTMLTemplateElement>('template[data-rw-pieces-text]');
    if (this.piecesLabel && tpl) {
      this.piecesLabel.textContent = tpl.content.textContent?.trim() || '';
      if (!silent) {
        this.piecesLabel.classList.remove('is-swap');
        void this.piecesLabel.offsetWidth;
        this.piecesLabel.classList.add('is-swap');
      }
    }

    if (!silent) {
      // Sweep animation
      if (!this.reducedMotion) {
        this.stage.classList.remove('is-sweep');
        void this.stage.offsetWidth;
        this.stage.classList.add('is-sweep');
        const sweepEl = this.stage.querySelector('.rw__sweep');
        sweepEl?.addEventListener(
          'animationend',
          () => this.stage.classList.remove('is-sweep'),
          { once: true },
        );
      }

      // Live announcement
      const activeHero = this.heroes[normalized];
      if (this.liveEl && activeHero?.dataset.label) {
        this.liveEl.textContent = activeHero.dataset.label;
      }

      this.clearHot();
      if (this.playing) {
        this.restartAutoplay();
      }
    }

    this.kick();
  }

  private moveTo(T: number): void {
    this.target = T;
    this.setStill(false);
    this.setIndex(wrapMod(Math.round(T), LOOK_COUNT), false);
    this.kick();
  }

  private next(): void {
    this.moveTo(Math.round(this.target) + 1);
  }

  private prev(): void {
    this.moveTo(Math.round(this.target) - 1);
  }

  private go(lookIndex: number): void {
    const delta = shortestLoopDelta(this.index, lookIndex, LOOK_COUNT);
    this.moveTo(Math.round(this.target) + delta);
  }

  private play(state: boolean): void {
    this.playing = state;
    this.classList.toggle('is-playing', state);
    this.autoBtn?.setAttribute('aria-pressed', state ? 'true' : 'false');
    this.autoBtn?.setAttribute('aria-label', state ? 'Pause autoplay' : 'Play autoplay');
    if (this.autoplayTimer !== null) {
      window.clearTimeout(this.autoplayTimer);
      this.autoplayTimer = null;
    }
    if (state) {
      if (this.panelHover) {
        this.classList.add('is-hover-paused');
      } else {
        this.restartAutoplay();
      }
    } else {
      this.classList.remove('is-hover-paused');
      this.ticks.forEach((t) => t.classList.remove('is-run'));
    }
  }

  private restartAutoplay(): void {
    if (this.autoplayTimer !== null) {
      window.clearTimeout(this.autoplayTimer);
      this.autoplayTimer = null;
    }
    this.ticks.forEach((t) => t.classList.remove('is-run'));
    if (!this.playing || this.engaged || this.panelHover) return;

    const activeTick = this.ticks[this.index];
    if (activeTick) {
      void activeTick.offsetWidth;
      activeTick.classList.add('is-run');
    }

    this.autoplayTimer = window.setTimeout(() => {
      this.autoplayTimer = null;
      if (
        this.playing &&
        this.visible &&
        !this.dragging &&
        !document.hidden &&
        !this.panelHover &&
        !this.zoomed &&
        !this.engaged
      ) {
        this.next();
      } else if (this.playing && !this.engaged && !this.panelHover) {
        this.restartAutoplay();
      }
    }, this.speed);
  }

  private engage(): void {
    this.engaged = true;
    if (this.playing) {
      this.play(false);
    }
  }

  // Pointer drag & custom cursor
  private handleStagePointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.zoomed) return;
    this.dragPointerId = e.pointerId;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragStartTarget = this.target;
    this.dragAbandoned = false;
    this.dragSamples = [{ x: e.clientX, time: performance.now() }];
  }

  private handleStagePointerMove(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && this.cursorEl && !this.zoomed) {
      const rect = this.stage.getBoundingClientRect();
      this.cursorTx = e.clientX - rect.left;
      this.cursorTy = e.clientY - rect.top;
      if (!this.cursorActive) {
        this.cursorActive = true;
        this.cursorX = this.cursorTx;
        this.cursorY = this.cursorTy;
        this.cursorEl.style.transform = `translate3d(${this.cursorX}px, ${this.cursorY}px, 0)`;
        this.cursorEl.classList.add('is-on');
      } else {
        this.startCursorLoop();
      }
      this.updateCursorMode(e.target as HTMLElement | null);
    }

    if (this.dragPointerId === null || e.pointerId !== this.dragPointerId) return;

    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      this.finishDrag(e);
      return;
    }

    if (this.dragAbandoned) return;

    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;

    if (!this.dragging) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > 1.2 * Math.abs(dy)) {
        this.dragging = true;
        this.classList.add('is-dragging');
        this.setStill(false);
        try {
          this.stage.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors
        }
      } else if (Math.abs(dy) > 10) {
        this.dragAbandoned = true;
        return;
      } else {
        return;
      }
    }

    const now = performance.now();
    this.dragSamples.push({ x: e.clientX, time: now });
    if (this.dragSamples.length > 6) {
      this.dragSamples.shift();
    }

    this.target = this.dragStartTarget - dx / this.unit;
    this.kick();
  }

  private handleStagePointerUp(e: PointerEvent): void {
    if (this.dragPointerId === null || e.pointerId !== this.dragPointerId) return;
    this.finishDrag(e);
  }

  private finishDrag(e: PointerEvent): void {
    const wasDragging = this.dragging;
    const pid = this.dragPointerId;
    this.dragPointerId = null;
    this.dragging = false;
    this.dragAbandoned = false;
    this.classList.remove('is-dragging');

    if (pid !== null && this.stage.hasPointerCapture?.(pid)) {
      try {
        this.stage.releasePointerCapture(pid);
      } catch {
        // Ignore release errors
      }
    }

    if (!wasDragging) return;

    this.suppressClickUntil = performance.now() + 220;
    const dx = e.clientX - this.dragStartX;
    let vx = 0;
    if (this.dragSamples.length >= 2) {
      const first = this.dragSamples[0];
      const last = this.dragSamples[this.dragSamples.length - 1];
      const dt = last.time - first.time;
      if (dt > 0) {
        vx = (last.x - first.x) / dt;
      }
    }

    const from = Math.round(this.dragStartTarget);
    const nextTarget = this.mobile
      ? computeMobileSwipeTarget(from, dx, vx)
      : computeDesktopMomentumTarget(from, this.target, vx, this.unit);

    this.moveTo(nextTarget);
  }

  private cancelActiveDrag(): void {
    if (this.dragPointerId === null && !this.dragging) return;
    const wasDragging = this.dragging;
    const pid = this.dragPointerId;
    this.dragPointerId = null;
    this.dragging = false;
    this.dragAbandoned = false;
    this.classList.remove('is-dragging');
    if (pid !== null && this.stage.hasPointerCapture?.(pid)) {
      try {
        this.stage.releasePointerCapture(pid);
      } catch {
        // Ignore release errors
      }
    }
    if (wasDragging) {
      this.moveTo(Math.round(this.target));
    }
  }

  private handleStagePointerLeave(): void {
    if (!this.cursorEl) return;
    this.cursorActive = false;
    this.cursorEl.classList.remove('is-on', 'is-link', 'is-view');
    if (this.cursorRafId !== null) {
      window.cancelAnimationFrame(this.cursorRafId);
      this.cursorRafId = null;
    }
  }

  private updateCursorMode(target: HTMLElement | null): void {
    if (!this.cursorEl) return;
    if (this.dragging || !target) {
      this.cursorEl.classList.remove('is-view', 'is-link');
      return;
    }
    const isZoom = Boolean(target.closest('[data-rw-zoom]'));
    const isLink = Boolean(target.closest('[data-rw-pin], .rw__hit'));
    this.cursorEl.classList.toggle('is-view', isZoom);
    this.cursorEl.classList.toggle('is-link', !isZoom && isLink);
  }

  private startCursorLoop(): void {
    if (this.cursorRafId !== null || !this.cursorEl) return;
    const step = () => {
      this.cursorRafId = null;
      if (!this.cursorEl || !this.cursorActive) return;
      const factor = this.reducedMotion ? 1 : 0.18;
      this.cursorX += (this.cursorTx - this.cursorX) * factor;
      this.cursorY += (this.cursorTy - this.cursorY) * factor;
      this.cursorEl.style.transform = `translate3d(${this.cursorX.toFixed(1)}px, ${this.cursorY.toFixed(1)}px, 0)`;
      if (Math.hypot(this.cursorTx - this.cursorX, this.cursorTy - this.cursorY) >= 0.2) {
        this.cursorRafId = window.requestAnimationFrame(step);
      }
    };
    this.cursorRafId = window.requestAnimationFrame(step);
  }

  private handleStageWheel(e: WheelEvent): void {
    if (this.zoomed) return;
    const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * scale;
    const dy = e.deltaY * scale;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const pageCanScrollY = document.documentElement.scrollHeight > window.innerHeight + 2;

    let delta = 0;
    if (absX > absY) {
      delta = dx;
    } else if (!this.mobile && !pageCanScrollY && absY > 0) {
      delta = dy;
    } else {
      return;
    }

    e.preventDefault();
    const step = processWheelStep(this.wheelState, delta, performance.now());
    if (step > 0) {
      this.next();
    } else if (step < 0) {
      this.prev();
    }
  }

  private handleDocumentKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    const bagDialog = document.getElementById('bag-dialog') as HTMLDialogElement | null;
    if (bagDialog?.open) return;

    if (this.activeSheetCard) {
      e.preventDefault();
      this.closeActiveSheet(true);
      return;
    }
    if (this.querySelector('.rw__item.is-picking')) {
      e.preventDefault();
      this.closeAllPickers(true);
      return;
    }
    if (this.zoomed) {
      e.preventDefault();
      this.closePopup(true);
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (document.activeElement === this.stage && !this.zoomed) {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.prev();
      }
    }
  }

  private handleClickCapture(e: MouseEvent): void {
    if (performance.now() < this.suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  private handleSectionClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-rw-pick-trigger]')) {
      e.preventDefault();
    }

    // Engage on interactive clicks inside panel
    if (target.closest('.rw__panel') && target.closest('button, a, input, select, label')) {
      this.engage();
    }

    this.routeActionClick(target);
  }

  private routeActionClick(target: HTMLElement): void {
    // 1. pick-close
    if (target.closest('[data-rw-pick-close]')) {
      this.closeActiveSheet(true);
      return;
    }

    // 2. popup close button
    if (target.closest('[data-rw-zoom-close]')) {
      this.closePopup(true);
      return;
    }

    // 3. click on popup backdrop or stage beside model
    if (this.zoomed && this.lbEl && target.closest('[data-rw-lb]')) {
      const clickedModel = Boolean(target.closest('.rw__lb-model'));
      const clickedPin = Boolean(target.closest('[data-rw-pin]'));
      if (!clickedModel && !clickedPin) {
        this.closePopup(true);
        return;
      }
    }

    // 4. zoom button
    if (target.closest('[data-rw-zoom]')) {
      this.openPopup();
      return;
    }

    // 5. next
    if (target.closest('[data-rw-next]')) {
      this.next();
      return;
    }

    // 6. prev
    if (target.closest('[data-rw-prev]')) {
      this.prev();
      return;
    }

    // 7. tick
    const tickBtn = target.closest<HTMLElement>('[data-rw-tick]');
    if (tickBtn) {
      const idx = Number(tickBtn.dataset.rwTick);
      if (!Number.isNaN(idx)) this.go(idx);
      return;
    }

    // 8. autoplay toggle
    if (target.closest('[data-rw-auto]')) {
      if (!this.playing) {
        this.engaged = false;
      }
      this.play(!this.playing);
      return;
    }

    // 9. pin
    const pinBtn = target.closest<HTMLElement>('[data-rw-pin]');
    if (pinBtn) {
      this.engage();
      const num = pinBtn.dataset.rwPin;
      if (num) this.hot(num, true);
      return;
    }

    // 10. queue body [data-rw-go]
    const goBtn = target.closest<HTMLElement>('[data-rw-go]');
    if (goBtn) {
      const bodyEl = goBtn.closest<HTMLElement>('[data-rw-model]');
      const bodySlot = this.bodies.find((b) => b.el === bodyEl);
      if (bodySlot) {
        const roundedTarget = Math.round(this.target);
        const k =
          this.mode === 'ring'
            ? computeRingRank(bodySlot.bodyIndex, roundedTarget, BODY_COUNT)
            : wrapMod(bodySlot.bodyIndex - roundedTarget, BODY_COUNT);
        if (k === 0) {
          this.openPopup();
        } else if (Math.abs(k) < LOOK_COUNT) {
          this.moveTo(roundedTarget + k);
        }
      }
      return;
    }

    // 10.5. size pill click (marks card touched even when clicking an already-checked default radio)
    const pillEl = target.closest<HTMLElement>('.rw__pill');
    if (pillEl) {
      const picker = pillEl.closest<HTMLElement>('[data-rw-picker]');
      const card = picker ? this.cardByPicker.get(picker) ?? picker.closest<HTMLElement>('[data-rw-card]') : null;
      if (card && picker) {
        this.engage();
        card.dataset.touched = '1';
        this.syncPickerSelection(card, picker, false);
      }
      return;
    }

    // 11. size confirm
    const confirmBtn = target.closest<HTMLButtonElement>('[data-rw-confirm]');
    if (confirmBtn) {
      const picker = confirmBtn.closest<HTMLElement>('[data-rw-picker]');
      const card = picker ? this.cardByPicker.get(picker) ?? picker.closest<HTMLElement>('[data-rw-card]') : null;
      if (card && picker) {
        void this.confirmCard(card, picker);
      }
      return;
    }

    // 12. plus button or product card link trigger
    const addBtn = target.closest<HTMLElement>('[data-rw-add], [data-rw-pick-trigger]');
    if (addBtn) {
      const card = addBtn.closest<HTMLElement>('[data-rw-card]');
      if (card) {
        const directId = Number(card.dataset.variantId);
        if (
          addBtn.hasAttribute('data-rw-add') &&
          Number.isSafeInteger(directId) &&
          directId > 0 &&
          !card.classList.contains('is-picking')
        ) {
          void this.addDirectCard(card, directId);
        } else {
          this.toggleCardPicker(card);
        }
      }
      return;
    }

    // 13. add full look
    const allBtn = target.closest<HTMLButtonElement>('[data-rw-all]');
    if (allBtn) {
      const panel = allBtn.closest<HTMLElement>('[data-rw-panel]');
      if (panel) void this.addFullLook(panel, allBtn);
    }
  }

  private handleChange(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('.rw__panel') || target.closest('.rw-sheet-host')) {
      this.engage();
    }
    const picker = target.closest<HTMLElement>('[data-rw-picker]');
    if (picker) {
      const card = this.cardByPicker.get(picker) ?? picker.closest<HTMLElement>('[data-rw-card]');
      if (card) {
        this.syncPickerSelection(card, picker, false);
      }
    }
  }

  // Hot linking between pins and panel rows
  private handlePanelPointerOver(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-rw-card]');
    if (!card) return;
    const num = card.dataset.rwCard;
    if (num) this.hot(num, false);
  }

  private handlePanelPointerOut(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const card = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-rw-card]');
    if (!card) return;
    const related = e.relatedTarget as Node | null;
    if (related && card.contains(related)) return;
    this.clearHot();
  }

  private clearHot(): void {
    this.querySelectorAll('.is-hot').forEach((el) => el.classList.remove('is-hot'));
  }

  private hot(num: string, scroll: boolean): void {
    this.clearHot();

    const pinScope = this.zoomed && this.lbStage ? this.lbStage : this.heroes[this.index];
    const pin = pinScope?.querySelector<HTMLElement>(`[data-rw-pin="${num}"]`);
    pin?.classList.add('is-hot');

    const activePanel = this.panels[this.index];
    const card = activePanel?.querySelector<HTMLElement>(`[data-rw-card="${num}"]`);
    if (card) {
      card.classList.add('is-hot');
      if (scroll) {
        this.revealCard(card);
      }
    }
  }

  private revealCard(card: HTMLElement): void {
    const list = card.closest<HTMLElement>('.rw__items');
    const behavior: ScrollBehavior = this.reducedMotion ? 'auto' : 'smooth';
    if (list) {
      if (list.scrollWidth > list.clientWidth + 2) {
        const listRect = list.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();
        const targetLeft = list.scrollLeft + (cardRect.left - listRect.left) - 20;
        list.scrollTo({ left: Math.max(0, targetLeft), behavior });
        return;
      }
      if (list.scrollHeight > list.clientHeight + 2) {
        const targetTop = card.offsetTop - list.offsetTop - 12;
        list.scrollTo({ top: Math.max(0, targetTop), behavior });
        return;
      }
    }
    const rect = card.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight - 140) {
      window.scrollBy({
        top: rect.top - 0.3 * window.innerHeight,
        behavior,
      });
    }
  }

  // Size Pickers & Mobile Bottom Sheet
  private getPickerForCard(card: HTMLElement): HTMLElement | null {
    const inline = card.querySelector<HTMLElement>('[data-rw-picker]');
    if (inline) return inline;
    const btn = card.querySelector<HTMLElement>('[data-rw-add]');
    const id = btn?.getAttribute('aria-controls');
    return id ? document.getElementById(id) : null;
  }

  private syncPickerSelection(card: HTMLElement, picker: HTMLElement, initial: boolean): void {
    const variants = this.variantsByPicker.get(picker) ?? [];
    const fieldsets = Array.from(picker.querySelectorAll<HTMLElement>('.rw__opt'));
    const selectedValues = fieldsets.map((fs) => {
      const checked = fs.querySelector<HTMLInputElement>('input[type="radio"]:checked');
      return checked?.value ?? '';
    });

    // Update unavailable pills
    fieldsets.forEach((fs, optIdx) => {
      fs.querySelectorAll<HTMLElement>('.rw__pill').forEach((pill) => {
        const input = pill.querySelector<HTMLInputElement>('input[type="radio"]');
        if (!input) return;
        const val = input.value;
        const hasMatch = variants.some(
          (v) =>
            v.a &&
            v.o[optIdx] === val &&
            selectedValues.every((sv, idx) => idx === optIdx || !sv || v.o[idx] === sv),
        );
        pill.classList.toggle('is-unavailable', !hasMatch);
      });
    });

    const match = variants.find(
      (v) => v.o.length === selectedValues.length && v.o.every((val, idx) => val === selectedValues[idx]),
    );

    const confirmBtn = picker.querySelector<HTMLButtonElement>('[data-rw-confirm]');
    const confirmLabel = picker.querySelector<HTMLElement>('[data-rw-confirm-label]');
    const soldOutCopy = this.dataset.msgSoldout || 'Sold out';

    if (match && match.a) {
      card.dataset.selected = String(match.id);
      if (confirmBtn) confirmBtn.disabled = false;
      if (confirmLabel) confirmLabel.textContent = confirmLabel.dataset.add || 'Add to bag';
    } else {
      delete card.dataset.selected;
      if (confirmBtn) confirmBtn.disabled = true;
      if (confirmLabel) confirmLabel.textContent = soldOutCopy;
    }

    if (!initial) {
      card.dataset.touched = '1';
    }
  }

  private toggleCardPicker(card: HTMLElement): void {
    if (card.classList.contains('is-added') || card.classList.contains('is-loading')) return;
    if (card.classList.contains('is-picking')) {
      this.closeCardPicker(card, false);
    } else {
      this.openCardPicker(card, true);
    }
  }

  private openCardPicker(card: HTMLElement, focusRadio: boolean): void {
    if (card.classList.contains('is-added')) return;
    const picker = this.getPickerForCard(card);
    if (!picker) return;

    if (this.mobile) {
      if (this.activeSheetCard && this.activeSheetCard !== card) {
        this.closeActiveSheet(false);
      }
      this.ensureSheetHost();
      if (this.sheetHost) {
        this.copyTokensToSheetHost();
        this.sheetHost.appendChild(picker);
        picker.hidden = false;
        void this.sheetHost.offsetWidth;
        this.sheetHost.classList.add('is-open');
        this.activeSheetCard = card;
        this.classList.add('rw--picking');
      }
    } else {
      picker.hidden = false;
    }

    card.classList.add('is-picking');
    const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
    addBtn?.setAttribute('aria-expanded', 'true');

    if (focusRadio) {
      const checked = picker.querySelector<HTMLInputElement>('input[type="radio"]:checked');
      checked?.focus({ preventScroll: true });
    }
    if (!this.mobile) {
      this.revealCard(card);
    }
  }

  private closeCardPicker(card: HTMLElement, returnFocus: boolean): void {
    const picker = this.getPickerForCard(card);
    if (picker) {
      picker.hidden = true;
      if (picker.parentElement !== card) {
        card.appendChild(picker);
      }
    }
    card.classList.remove('is-picking');
    const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
    if (!card.classList.contains('is-added')) {
      addBtn?.setAttribute('aria-expanded', 'false');
    }
    if (this.activeSheetCard === card) {
      this.activeSheetCard = null;
      this.sheetHost?.classList.remove('is-open');
      this.classList.remove('rw--picking');
    }
    if (returnFocus) {
      addBtn?.focus({ preventScroll: true });
    }
  }

  private closeActiveSheet(returnFocus: boolean): void {
    if (!this.activeSheetCard) return;
    this.closeCardPicker(this.activeSheetCard, returnFocus);
  }

  private closeAllPickers(returnFocus: boolean): void {
    if (this.activeSheetCard) {
      this.closeActiveSheet(returnFocus);
    }
    const openCards = Array.from(this.querySelectorAll<HTMLElement>('.rw__item.is-picking'));
    openCards.forEach((card, idx) => {
      this.closeCardPicker(card, returnFocus && idx === openCards.length - 1);
    });
  }

  private dockAllPickers(): void {
    if (this.activeSheetCard) {
      this.closeCardPicker(this.activeSheetCard, false);
    }
    if (this.sheetHost) {
      this.sheetHost.querySelectorAll<HTMLElement>('[data-rw-picker]').forEach((picker) => {
        const card = this.cardByPicker.get(picker);
        picker.hidden = true;
        if (card) {
          card.appendChild(picker);
          card.classList.remove('is-picking');
          const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
          if (!card.classList.contains('is-added')) {
            addBtn?.setAttribute('aria-expanded', 'false');
          }
        }
      });
      this.sheetHost.classList.remove('is-open');
    }
    this.classList.remove('rw--picking');
  }

  private ensureSheetHost(): void {
    if (this.sheetHost) return;
    const host = document.createElement('div');
    host.className = 'rw-sheet-host';

    const scrim = document.createElement('button');
    scrim.className = 'rw__pick-scrim';
    scrim.type = 'button';
    scrim.setAttribute('data-rw-pick-close', '');
    scrim.tabIndex = -1;
    scrim.setAttribute('aria-hidden', 'true');
    host.appendChild(scrim);

    host.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target) this.routeActionClick(target);
    });
    host.addEventListener('change', (e) => this.handleChange(e));
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeActiveSheet(true);
      }
    });

    document.body.appendChild(host);
    this.sheetHost = host;
  }

  private copyTokensToSheetHost(): void {
    if (!this.sheetHost) return;
    const cs = window.getComputedStyle(this);
    for (const token of SHEET_TOKENS) {
      const val = cs.getPropertyValue(token).trim();
      if (val) this.sheetHost.style.setProperty(token, val);
    }
    this.sheetHost.style.fontFamily = cs.fontFamily;
    this.sheetHost.style.color = cs.color;
  }

  private async confirmCard(card: HTMLElement, picker: HTMLElement): Promise<void> {
    if (card.classList.contains('is-added') || card.classList.contains('is-loading')) return;
    this.syncPickerSelection(card, picker, false);
    card.dataset.touched = '1';

    const variantId = Number(card.dataset.selected);
    const panel = card.closest<HTMLElement>('[data-rw-panel]');
    const msgEl = panel?.querySelector<HTMLElement>('[data-rw-msg]');
    if (msgEl) msgEl.textContent = '';

    if (!Number.isSafeInteger(variantId)) {
      if (msgEl) msgEl.textContent = this.dataset.msgError || 'Couldn’t add to bag. Please try again.';
      return;
    }

    card.classList.add('is-loading');
    try {
      await stylingBag.add([{ id: variantId, quantity: 1 }]);
      this.markCardAdded(card);
      if (this.mobile && !this.reducedMotion && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      if (panel) this.checkPanelComplete(panel);
    } catch {
      card.classList.remove('is-loading');
      if (msgEl) msgEl.textContent = this.dataset.msgError || 'Couldn’t add to bag. Please try again.';
    }
  }

  private async addDirectCard(card: HTMLElement, variantId: number): Promise<void> {
    if (card.classList.contains('is-added') || card.classList.contains('is-loading')) return;
    const panel = card.closest<HTMLElement>('[data-rw-panel]');
    const msgEl = panel?.querySelector<HTMLElement>('[data-rw-msg]');
    if (msgEl) msgEl.textContent = '';

    card.classList.add('is-loading');
    try {
      await stylingBag.add([{ id: variantId, quantity: 1 }]);
      this.markCardAdded(card);
      if (this.mobile && !this.reducedMotion && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      if (panel) this.checkPanelComplete(panel);
    } catch {
      card.classList.remove('is-loading');
      if (msgEl) msgEl.textContent = this.dataset.msgError || 'Couldn’t add to bag. Please try again.';
    }
  }

  private markCardAdded(card: HTMLElement): void {
    card.classList.remove('is-loading');
    card.classList.add('is-added');
    this.closeCardPicker(card, false);
    const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
    if (addBtn) {
      const addedLabel = addBtn.dataset.addedLabel;
      if (addedLabel) addBtn.setAttribute('aria-label', addedLabel);
      addBtn.removeAttribute('aria-expanded');
    }
  }

  private unmarkCardAdded(card: HTMLElement): void {
    card.classList.remove('is-added', 'is-loading');
    delete card.dataset.touched;
    const addBtn = card.querySelector<HTMLButtonElement>('[data-rw-add]');
    if (addBtn) {
      if (addBtn.dataset.addLabel) {
        addBtn.setAttribute('aria-label', addBtn.dataset.addLabel);
      }
      addBtn.setAttribute('aria-expanded', 'false');
    }
  }

  private async addFullLook(panel: HTMLElement, ctaBtn: HTMLButtonElement): Promise<void> {
    if (panel.classList.contains('is-complete') || ctaBtn.classList.contains('is-loading')) return;
    const msgEl = panel.querySelector<HTMLElement>('[data-rw-msg]');
    if (msgEl) msgEl.textContent = '';

    const cards = Array.from(panel.querySelectorAll<HTMLElement>('[data-rw-card]')).filter(
      (c) => !c.classList.contains('is-added') && !c.classList.contains('is-soldout'),
    );

    const ready: { card: HTMLElement; variantId: number }[] = [];
    const pending: HTMLElement[] = [];

    for (const card of cards) {
      const directId = Number(card.dataset.variantId);
      const picker = this.getPickerForCard(card);
      const variants = picker ? this.variantsByPicker.get(picker) ?? [] : [];
      const availableVariants = variants.filter((v) => v.a);
      const selectedId = Number(card.dataset.selected);
      const isAlreadyOpenDesktop = !this.mobile && card.classList.contains('is-picking');

      if (Number.isSafeInteger(directId) && directId > 0) {
        ready.push({ card, variantId: directId });
      } else if (availableVariants.length === 1) {
        ready.push({ card, variantId: availableVariants[0].id });
      } else if (
        (card.dataset.touched === '1' || isAlreadyOpenDesktop) &&
        Number.isSafeInteger(selectedId) &&
        selectedId > 0
      ) {
        ready.push({ card, variantId: selectedId });
      } else {
        pending.push(card);
      }
    }

    if (ready.length > 0) {
      ctaBtn.classList.add('is-loading');
      ready.forEach(({ card }) => card.classList.add('is-loading'));
      try {
        await stylingBag.add(ready.map(({ variantId }) => ({ id: variantId, quantity: 1 })));
        ready.forEach(({ card }) => this.markCardAdded(card));
        if (this.mobile && !this.reducedMotion && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } catch {
        ready.forEach(({ card }) => card.classList.remove('is-loading'));
        ctaBtn.classList.remove('is-loading');
        if (msgEl) msgEl.textContent = this.dataset.msgError || 'Couldn’t add to bag. Please try again.';
        return;
      }
      ctaBtn.classList.remove('is-loading');
    }

    if (pending.length > 0) {
      if (this.mobile) {
        this.openCardPicker(pending[0], true);
      } else {
        pending.forEach((card, idx) => this.openCardPicker(card, idx === 0));
      }
      this.revealCard(pending[0]);
      const titles = pending.map((c) => c.dataset.title || '').filter(Boolean);
      const tpl = this.dataset.msgChoose || 'Pick a size for: [items]';
      if (msgEl) {
        msgEl.textContent = tpl.replace('[items]', titles.join(', '));
      }
    }

    this.checkPanelComplete(panel);
  }

  private checkPanelComplete(panel: HTMLElement): void {
    const cards = Array.from(panel.querySelectorAll<HTMLElement>('[data-rw-card]'));
    const complete = cards.length >= 2 && cards.every((c) => c.classList.contains('is-added'));
    panel.classList.toggle('is-complete', complete);
    if (complete) {
      const msgEl = panel.querySelector<HTMLElement>('[data-rw-msg]');
      if (msgEl) msgEl.textContent = '';
    }
  }

  // "View look" popup (lightbox)
  private sizePopupModel(wrapper: HTMLElement): void {
    if (!this.lbStage) return;
    const rect = this.lbStage.getBoundingClientRect();
    const h = Math.max(160, Math.min(rect.height, rect.width / 0.5625));
    wrapper.style.setProperty('--rw-model-h', `${Math.round(h)}px`);
    const sizesVal = `${Math.round(h * 0.5625)}px`;
    wrapper.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.sizes = sizesVal;
    });
  }

  private openPopup(): void {
    if (this.zoomed || !this.lbEl || !this.lbStage) return;
    const hero = this.heroes[this.index];
    const heroFig = hero?.querySelector<HTMLElement>('.rw__figure');
    const heroShadow = hero?.querySelector<HTMLElement>('.rw__shadow');
    if (!hero || !heroFig) return;

    this.engage();
    this.clearHot();
    this.handleStagePointerLeave();

    if (this.lbCleanupTimer !== null) {
      window.clearTimeout(this.lbCleanupTimer);
      this.lbCleanupTimer = null;
    }

    const fromRect = heroFig.getBoundingClientRect();

    const wrapper = document.createElement('div');
    wrapper.className = 'rw__lb-model';
    const foot = hero.style.getPropertyValue('--rw-foot');
    if (foot) wrapper.style.setProperty('--rw-foot', foot);

    if (heroShadow) {
      wrapper.appendChild(heroShadow.cloneNode(true));
    }
    const figClone = heroFig.cloneNode(true) as HTMLElement;
    figClone.querySelector('[data-rw-zoom]')?.remove();
    figClone.querySelectorAll<HTMLButtonElement>('[data-rw-pin]').forEach((pin) => {
      pin.tabIndex = 0;
      const leftPct = parseFloat(pin.style.left);
      if (Number.isFinite(leftPct) && leftPct > 54) {
        pin.dataset.tipSide = 'left';
      }
    });
    figClone.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      img.loading = 'eager';
      img.classList.add('is-decoded');
    });
    wrapper.appendChild(figClone);

    this.lbStage.replaceChildren(wrapper);
    this.lbActiveModel = wrapper;
    this.sizePopupModel(wrapper);

    const word = this.lbEl.dataset.word || 'Look';
    const padded = String(this.index + 1).padStart(2, '0');
    if (this.lbKicker) this.lbKicker.textContent = `${word} ${padded}`;
    if (this.lbName) this.lbName.textContent = hero.dataset.name || '';

    this.zoomed = true;
    this.classList.add('rw--zoom');
    this.lbEl.setAttribute('aria-hidden', 'false');
    if (this.lbClose) this.lbClose.tabIndex = 0;

    if (!this.reducedMotion && fromRect.height > 0) {
      const toRect = figClone.getBoundingClientRect();
      if (toRect.height > 0) {
        const dx = fromRect.left - toRect.left;
        const dy = fromRect.bottom - toRect.bottom;
        const scale = fromRect.height / toRect.height;
        wrapper.style.transformOrigin = '0 100%';
        wrapper.style.transition = 'none';
        wrapper.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
        void wrapper.offsetWidth;
        wrapper.style.removeProperty('transition');
        wrapper.style.removeProperty('transform');
      }
    }

    this.lbClose?.focus({ preventScroll: true });
  }

  private closePopup(restoreFocus: boolean): void {
    if (!this.zoomed || !this.lbEl || !this.lbStage) return;
    const focusWasInside = this.lbEl.contains(document.activeElement);
    const hero = this.heroes[this.index];
    const heroFig = hero?.querySelector<HTMLElement>('.rw__figure');
    const wrapper = this.lbActiveModel;
    const cloneFig = wrapper?.querySelector<HTMLElement>('.rw__figure');

    if (!this.reducedMotion && wrapper && heroFig && cloneFig) {
      const fromRect = heroFig.getBoundingClientRect();
      const toRect = cloneFig.getBoundingClientRect();
      if (fromRect.height > 0 && toRect.height > 0) {
        const dx = fromRect.left - toRect.left;
        const dy = fromRect.bottom - toRect.bottom;
        const scale = fromRect.height / toRect.height;
        wrapper.style.transformOrigin = '0 100%';
        wrapper.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      }
    }

    this.zoomed = false;
    this.classList.remove('rw--zoom');
    this.lbEl.setAttribute('aria-hidden', 'true');
    if (this.lbClose) this.lbClose.tabIndex = -1;
    this.clearHot();

    const cleanup = () => {
      this.lbStage?.replaceChildren();
      this.lbActiveModel = null;
      this.lbCleanupTimer = null;
    };

    if (this.reducedMotion) {
      cleanup();
    } else {
      this.lbCleanupTimer = window.setTimeout(cleanup, 950);
    }

    if (restoreFocus && focusWasInside) {
      this.stage.focus({ preventScroll: true });
    }
  }
}

export function registerRunwayElement(): void {
  if (!customElements.get('runway-section')) {
    customElements.define('runway-section', RunwaySection);
  }
}
