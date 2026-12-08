import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSelectedFacility } from '../features/facilities/useSelectedFacility';
import type { Dataset, Facility } from '../schema';
import { isFacilityVacancyExpired } from '../lib/vacancy-expiry';
import { summarizeDataset } from '../lib/dataset-summary';
import { listFacilities } from '../lib/list-facilities';
import { DatasetHeading } from '../features/dataset/DatasetHeading';
import { useExpiredWards } from '../features/dataset/useExpiredWards';
import { Sources } from '../features/dataset/Sources';
import { FacilityList } from '../features/facilities/FacilityList';
import { FACILITY_ID_ATTRIBUTE, scrollToFacility } from '../features/facilities/scroll-to-facility';
import { useFilters } from '../features/filters/useFilters';
import { Filters } from '../features/filters/Filters';
import { useHome, type HomeChoice } from '../features/home/useHome';
import { HomeForm } from '../features/home/HomeForm';
import { MapLegend } from '../features/map/MapLegend';
import { MapFallback } from '../features/map/MapFallback';
import { createMapLoader } from '../features/map/map-loader';
import { scheduleTask } from '../lib/schedule-task';
import { ShortlistBar } from '../features/shortlist/ShortlistBar';
import { useShortlist } from '../features/shortlist/useShortlist';
import { ErrorBoundary } from './ErrorBoundary';
import { ScrollToTopButton } from './ScrollToTopButton';
import { ThemeToggle } from './ThemeToggle';
import styles from './App.module.css';

type MapViewComponent = typeof import('../features/map/MapView').MapView;

type MapLoadState =
  | { status: 'idle' }
  | { status: 'deferred' }
  | { status: 'loading' }
  | { status: 'ready'; MapView: MapViewComponent }
  | { status: 'error' };

const mapViewLoader = createMapLoader(() => import('../features/map/MapView').then((module) => module.MapView));

if (!window.matchMedia('(max-width: 860px)').matches) {
  mapViewLoader.preload();
}

const activateMap = (state: MapLoadState): MapLoadState => (state.status === 'idle' ? { status: 'loading' } : state);

function renderMapRenderError({ reset }: { reset: () => void }) {
  return <MapFallback reason="render-error" onRetry={reset} />;
}

function initialMapState(): MapLoadState {
  return window.matchMedia('(max-width: 860px)').matches ? { status: 'idle' } : { status: 'deferred' };
}

export default function App({ data }: { data: Dataset }) {
  const expiredWards = useExpiredWards(data.wards);
  const expiredWardIds = new Set(expiredWards.map((ward) => ward.id));
  const vacancyExpiredOf = (facility: Facility) => isFacilityVacancyExpired(facility, expiredWardIds);
  const summary = summarizeDataset(data);
  const { wardNames } = summary;
  const { home, setHome, clearHome } = useHome();
  const filters = useFilters({ wardIds: data.wards.map((w) => w.id), sort: home ? 'distance' : 'vacancy' });
  const { ages, wardIds, facilityTypes, onlyOpen, query, closeTime, hoursFlags, services, sort, setSort, followDefaultSort } =
    filters;
  const admissionMonths = new Map(data.wards.map((ward) => [ward.id, ward.admissionDate.slice(0, 7)]));
  const currentMonthOf = (facility: Facility) => admissionMonths.get(facility.ward) ?? '';
  const facilityIds = data.facilities.map((facility) => facility.id);
  const shortlist = useShortlist(facilityIds);
  const { displayIds } = shortlist;
  const [mobileTab, setMobileTab] = useState<'list' | 'map'>('list');
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 860px)').matches);
  const [mapState, setMapState] = useState(initialMapState);
  const retryMapLoad = () => setMapState({ status: 'loading' });
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const switchMobileView = (next: 'list' | 'map') => {
    setMobileTab(next);
    if (next === 'list') {
      startTransition(() => setMobileView('list'));
    } else {
      setMapState(activateMap);
      setMobileView('map');
    }
  };
  const listRef = useRef<HTMLElement>(null);
  const mapPaneRef = useRef<HTMLElement>(null);
  // 自宅を中央に置くときに避ける下端の要素。デスクトップは左下の凡例、モバイルは下部の表示切替。
  const bottomObstacleRef = useRef<HTMLElement>(null);
  const setBottomObstacle = (element: HTMLElement | null) => {
    bottomObstacleRef.current = element;
  };
  const pinnedRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 860px)');
    const onChange = () => {
      setIsMobile(media.matches);
      if (!media.matches) setMapState(activateMap);
    };
    media.addEventListener('change', onChange);
    // 初回描画から購読までの間に幅が変わると change を取りこぼすため、購読時点の値に合わせる
    onChange();
    return () => media.removeEventListener('change', onChange);
  }, []);
  const mapStatus = mapState.status;
  const MapView = mapState.status === 'ready' ? mapState.MapView : null;
  useEffect(() => {
    if (mapStatus !== 'deferred' && mapStatus !== 'loading') return undefined;
    let active = true;
    const load = () => {
      mapViewLoader.load().then(
        (component) => {
          if (active) setMapState({ status: 'ready', MapView: component });
        },
        () => {
          if (active) setMapState({ status: 'error' });
        },
      );
    };
    const cancel = mapStatus === 'deferred' ? scheduleTask(load) : undefined;
    if (mapStatus === 'loading') load();
    return () => {
      active = false;
      cancel?.();
    };
  }, [mapStatus]);

  const { visible, distanceOf, vacancyOf } = useMemo(
    () =>
      listFacilities(
        data.facilities,
        {
          ages,
          wardIds,
          facilityTypes,
          onlyOpen,
          query,
          closeTime,
          hoursFlags,
          services,
          sort,
          onlyIds: displayIds,
        },
        home,
      ),
    [data.facilities, ages, wardIds, facilityTypes, onlyOpen, query, closeTime, hoursFlags, services, sort, displayIds, home],
  );

  const { selectedId, setSelectedId } = useSelectedFacility(facilityIds, visible);
  const [scrollRequest, setScrollRequest] = useState<{ id: string } | null>(() => (selectedId ? { id: selectedId } : null));
  const activePinnedId = isMobile && pinnedId !== null && pinnedId === selectedId ? pinnedId : null;
  const activePinnedIdRef = useRef(activePinnedId);
  const isMobileRef = useRef(isMobile);
  useLayoutEffect(() => {
    activePinnedIdRef.current = activePinnedId;
    isMobileRef.current = isMobile;
  }, [activePinnedId, isMobile]);
  useEffect(() => {
    if (scrollRequest) scrollToFacility(scrollRequest.id);
  }, [scrollRequest]);

  const unpinKeepingCardPosition = (anchorId: string) => {
    const pinned = pinnedRef.current;
    const anchor = document.querySelector<HTMLElement>(`[${FACILITY_ID_ATTRIBUTE}="${CSS.escape(anchorId)}"]`);
    const pinnedRect = pinned?.getBoundingClientRect();
    const beforeTop = anchor?.getBoundingClientRect().top;
    if (!pinned || !pinnedRect || !anchor || beforeTop === undefined || pinnedRect.bottom > 0) {
      setPinnedId(null);
      return;
    }
    const pinnedMargin = Number.parseFloat(getComputedStyle(pinned).marginBottom) || 0;
    const pinnedHeight = pinnedRect.height + pinnedMargin;
    // ブラウザの scroll anchoring と手動補正が二重に効かないよう、このフレームだけ無効化して自前で位置を保つ。
    const rootStyle = document.documentElement.style;
    const previousOverflowAnchor = rootStyle.overflowAnchor;
    rootStyle.overflowAnchor = 'none';
    flushSync(() => setPinnedId(null));
    // 先にピン留め領域の高さぶん戻してから差分を合わせ、周辺カードの content-visibility 再ロックを避ける。
    if (pinnedHeight > 0) window.scrollBy(0, -pinnedHeight);
    const align = () => {
      const delta = anchor.getBoundingClientRect().top - beforeTop;
      if (Math.abs(delta) > 0.5) window.scrollBy(0, delta);
    };
    align();
    requestAnimationFrame(() => {
      align();
      requestAnimationFrame(() => {
        rootStyle.overflowAnchor = previousOverflowAnchor;
      });
    });
  };

  const deselect = () => {
    setSelectedId(null);
    setPinnedId(null);
  };

  const onHomeChosen = (source: HomeChoice) => {
    followDefaultSort();
    if (source !== 'location') deselect();
  };

  const select = (id: string, from: 'list' | 'map') => {
    setSelectedId(id);
    if (from === 'map') {
      if (isMobileRef.current) {
        setPinnedId(id);
      } else {
        setPinnedId(null);
        setScrollRequest({ id });
      }
    } else if (activePinnedIdRef.current && id !== activePinnedIdRef.current) {
      unpinKeepingCardPosition(id);
    }
  };

  const jumpToPinned = (id: string) => {
    flushSync(() => setPinnedId(null));
    scrollToFacility(id);
  };

  const focusAges = ages.length > 0 ? ages.join(' ') : undefined;

  return (
    <div className={`${styles.app} ${mobileView === 'list' ? styles.listView : styles.mapView}`}>
      <header className={styles.topbar}>
        <div className={styles.topbarHeading}>
          <DatasetHeading data={data} summary={summary} expiredWards={expiredWards} />
        </div>

        <div className={styles.topbarHome}>
          <HomeForm home={home} wardNames={wardNames} setHome={setHome} clearHome={clearHome} onHomeChosen={onHomeChosen} />
        </div>

        <div className={styles.topbarActions}>
          <a href="/guide/" className={styles.guideLink} aria-label="申込みガイド">
            <svg
              className={styles.guideIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 7v14" />
              <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
            </svg>
            <span>
              <span className={styles.guideLinkLong}>申込み</span>ガイド
            </span>
          </a>
          <ThemeToggle />
        </div>
      </header>

      <Filters wards={data.wards} state={filters} shortlist={shortlist} />

      <nav ref={isMobile ? setBottomObstacle : undefined} className={styles.mobileTabs} aria-label="表示切替">
        <button
          type="button"
          className={styles.mobileTab}
          aria-pressed={mobileTab === 'list'}
          onClick={() => switchMobileView('list')}
        >
          <svg
            className={styles.mobileTabIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 5h.01" />
            <path d="M3 12h.01" />
            <path d="M3 19h.01" />
            <path d="M8 5h13" />
            <path d="M8 12h13" />
            <path d="M8 19h13" />
          </svg>
          リスト
        </button>
        <button
          type="button"
          className={styles.mobileTab}
          aria-pressed={mobileTab === 'map'}
          onClick={() => switchMobileView('map')}
        >
          <svg
            className={styles.mobileTabIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" />
            <path d="M15 5.764v15" />
            <path d="M9 3.236v15" />
          </svg>
          地図
        </button>
      </nav>

      <main className={styles.layout}>
        <div className={styles.listPane}>
          <section ref={listRef} className={styles.list} aria-label="施設一覧" data-focus-ages={focusAges}>
            <ShortlistBar
              shortlist={shortlist}
              facilities={visible}
              ages={ages}
              distanceOf={distanceOf}
              vacancyExpiredOf={vacancyExpiredOf}
              onSelect={(id) => {
                select(id, 'list');
                setScrollRequest({ id });
              }}
            />
            <FacilityList
              facilities={visible}
              distanceOf={distanceOf}
              vacancyOf={vacancyOf}
              vacancyExpiredOf={vacancyExpiredOf}
              currentMonthOf={currentMonthOf}
              ages={ages}
              hasHome={!!home}
              sort={sort}
              onSortChange={setSort}
              showRank={sort === 'distance' && !!home}
              selectedId={selectedId}
              pinnedId={activePinnedId}
              pinnedRef={pinnedRef}
              onSelect={(id) => select(id, 'list')}
              onShowOnMap={(id) => {
                select(id, 'list');
                switchMobileView('map');
              }}
              isShortlisted={shortlist.isShortlisted}
              onToggleShortlist={shortlist.toggle}
              onJumpToPinned={jumpToPinned}
              onDismissPinned={() => setPinnedId(null)}
            />
            <Sources data={data} summary={summary} />
          </section>
          <ScrollToTopButton listRef={listRef} mapPaneRef={mapPaneRef} canExpandMap={isMobile && mobileView === 'map'} />
        </div>

        <section ref={mapPaneRef} className={styles.mapPane} aria-label="地図">
          {mapState.status === 'error' ? (
            <MapFallback reason="chunk-load" onRetry={retryMapLoad} />
          ) : (
            <ErrorBoundary fallback={renderMapRenderError}>
              {MapView && (
                <MapView
                  facilities={visible}
                  allFacilities={data.facilities}
                  vacancyOf={vacancyOf}
                  vacancyExpiredOf={vacancyExpiredOf}
                  distanceOf={distanceOf}
                  ages={ages}
                  home={home}
                  selectedId={selectedId}
                  mapShown={mobileView === 'map'}
                  bottomObstacleRef={bottomObstacleRef}
                  isShortlisted={shortlist.isShortlisted}
                  onSelect={(id) => select(id, 'map')}
                  onDeselect={deselect}
                  onToggleShortlist={shortlist.toggle}
                />
              )}
              <MapLegend ref={isMobile ? undefined : setBottomObstacle} hasHome={!!home} isMobile={isMobile} />
            </ErrorBoundary>
          )}
        </section>
      </main>
    </div>
  );
}
