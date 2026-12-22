'use client';

import { ArrowUpRight, ChevronDown, Search, Settings } from "lucide-react";
import { useState, useEffect } from 'react';
import { useSimStore } from '@/components/useSimStore';
import { loadSectors } from '@/lib/airspace';
import { getResourcePathsForDate } from '@/lib/dataPaths';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clearResourceCaches } from '@/lib/resourceCache';
import AgentModal from '@/components/AgentModal';
import AgentResultSummaryDialog from '@/components/AgentResultSummaryDialog';
import ReleaseNotesDialog from '@/components/ReleaseNotesDialog';
import SystemCreditsDialog from '@/components/SystemCreditsDialog';
import type { AgentRunRef } from '@/lib/agentRuns';
import FlightQueryDialog from '@/components/FlightQueryDialog';
import { APP_VERSION, VERSION_CODENAME } from '@/lib/version';
import { formatFlightLevelRange } from '@/lib/trafficVolumeFormat';
import SettingsDialog from '@/components/SettingsDialog';
import ServerTrafficBadge from '@/components/regulation/ServerTrafficBadge';
import { useExperimentalFeatures } from '@/components/useExperimentalFeaturesStore';

type SearchResult =
  | { id: string; type: 'flight'; flight: any }
  | { id: string; type: 'traffic_volume'; trafficVolume: any }
  | { id: string; type: 'collapsed_sector'; collapsedSector: any };

export default function Header() {
  const [showDropdown, setShowDropdown] = useState(false);
  const [showAnalyticsDropdown, setShowAnalyticsDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [trafficVolumes, setTrafficVolumes] = useState<any[]>([]);
  const [collapsedSectors, setCollapsedSectors] = useState<any[]>([]);
  const [showAgent, setShowAgent] = useState(false);
  const [showAgentSummary, setShowAgentSummary] = useState(false);
  const [agentSummaryRun, setAgentSummaryRun] = useState<AgentRunRef | null>(null);
  const [agentSolution, setAgentSolution] = useState<string | null>(null);
  const [showFlightQuery, setShowFlightQuery] = useState(false);
  const [flightQueryInitialPrompt, setFlightQueryInitialPrompt] = useState('');
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);
  const [showSystemCredits, setShowSystemCredits] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showRegulationDropdown, setShowRegulationDropdown] = useState(false);
  const [showDynamicRadDropdown, setShowDynamicRadDropdown] = useState(false);
  const [showRerouteDropdown, setShowRerouteDropdown] = useState(false);

  const router = useRouter();
  const { enabled: experimental } = useExperimentalFeatures();
  const {
    flights,
    setFocusMode,
    setFocusFlightIds,
    setT,
    t,
    appendSelectedTrafficVolume,
    setSelectedTrafficVolume,
    setSelectedCollapsedSector,
    setAirspaceDisplayMode,
    clearResourceDate,
    resetAll,
    logout,
    user,
    resourceDate,
  } = useSimStore();
  const pathname = usePathname();
  const dynamicRadActive = pathname === '/dynamic-rad' || pathname === '/rad-preview' || pathname === '/complexity';
  const rerouteActive = pathname === '/reroute' || pathname === '/reroute-scenarios';
  const regulationActive = pathname === '/regulations' || pathname?.startsWith('/flows');
  const analyticsActive =
    pathname?.includes('/original_count') ||
    pathname?.includes('/flow-evaluation') ||
    pathname?.includes('/regulation-comparison') ||
    pathname?.includes('/solution-comparison');
  const menuItemClass = (active: boolean, withFlex = false) =>
    `${withFlex ? 'flex items-center gap-2 ' : ''}w-full px-4 py-3 text-left text-sm rounded-lg transition-colors ${
      active
        ? 'text-blue-700 hover:bg-[var(--menu-hover-bg)]'
        : 'hover:bg-[var(--menu-hover-bg)]'
    }`;
  const restrictTrafficVolumeSearch = pathname === '/complexity';
  const supportsMultiTrafficVolumeSelection =
    pathname === '/' ||
    pathname === '/flows' ||
    pathname === '/regulations' ||
    pathname === '/reroute';

  // Load traffic volumes + collapsed sectors on component mount
  useEffect(() => {
    if (!resourceDate) return;
    let cancelled = false;
    setTrafficVolumes([]);
    setCollapsedSectors([]);

    const resourcePaths = getResourcePathsForDate(resourceDate);
    const loadAirspaceData = async () => {
      const [tvResult, csResult] = await Promise.allSettled([
        loadSectors(resourcePaths.airspaceGeojson),
        loadSectors(resourcePaths.collapsedSectorsGeojson),
      ]);

      if (cancelled) return;

      if (tvResult.status === 'fulfilled') {
        setTrafficVolumes(tvResult.value.features);
      } else {
        console.error("Failed to load traffic volumes:", tvResult.reason);
      }

      if (csResult.status === 'fulfilled') {
        setCollapsedSectors(csResult.value.features.filter((feature: any) => !!feature?.geometry));
      } else {
        console.error("Failed to load collapsed sectors:", csResult.reason);
      }
    };
    loadAirspaceData();

    return () => {
      cancelled = true;
    };
  }, [resourceDate]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setShowSearchResults(true);

    // Search for flights by identifier or callsign
    const matchingFlights = flights.filter(flight =>
      String(flight.flightId).toLowerCase().includes(searchQuery.toLowerCase()) ||
      (flight.callSign && String(flight.callSign).toLowerCase().includes(searchQuery.toLowerCase()))
    );

    // Search for traffic volumes by ID (exact match, case insensitive)
    const matchingTrafficVolumes = restrictTrafficVolumeSearch
      ? []
      : trafficVolumes.filter(volume =>
          volume.properties?.traffic_volume_id?.toLowerCase() === searchQuery.toLowerCase()
        );

    // Search for collapsed sectors by ID (exact match, case insensitive)
    const matchingCollapsedSectors = collapsedSectors.filter(sector =>
      String(sector.properties?.collapsed_sector || '').toLowerCase() === searchQuery.toLowerCase()
    );
    const { flLowerBound, flUpperBound } = useSimStore.getState();
    const matchingSector = matchingCollapsedSectors.find(({ properties }) =>
      (properties.min_fl ?? 0) <= flUpperBound && (properties.max_fl ?? 9999) >= flLowerBound
    ) ?? matchingCollapsedSectors[0];

    const results = [
      ...matchingFlights.map(flight => ({
        id: flight.flightId,
        type: 'flight' as const,
        flight
      })),
      ...matchingTrafficVolumes.map(volume => ({
        id: volume.properties.traffic_volume_id,
        type: 'traffic_volume' as const,
        trafficVolume: volume
      })),
      ...(matchingSector ? [{
        id: String(matchingSector.properties?.collapsed_sector || ''),
        type: 'collapsed_sector' as const,
        collapsedSector: matchingSector
      }] : [])
    ];

    // Simulate search delay
    setTimeout(() => {
      setSearchResults(results);
      setIsSearching(false);
    }, 500);
  };

  const handleSearchKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const handleFlightSelect = (flight: any) => {
    // Find the start and end time of the flight
    const startTime = flight.t0;
    const endTime = flight.t1;

    // If current time is out of the flight period, jump to the middle of the flight period
    if (t < startTime || t > endTime) {
      setT((startTime + endTime) / 2);
    }

    // Focus on this flight
    setFocusMode(true);
    setFocusFlightIds(new Set([flight.flightId]));

    // Close search results
    setShowSearchResults(false);
    setSearchQuery('');

    // Trigger map panning and popup (will need to communicate with MapCanvas)
    // We'll emit a custom event that MapCanvas can listen to
    const event = new CustomEvent('flight-search-select', {
      detail: { flight }
    });
    window.dispatchEvent(event);
  };

  const handleTrafficVolumeSelect = (trafficVolume: any) => {
    const trafficVolumeId = trafficVolume.properties.traffic_volume_id;
    setAirspaceDisplayMode('tv');
    setSelectedCollapsedSector(null);

    // Search should append on canvases that support multi-TV selection.
    if (supportsMultiTrafficVolumeSelection) {
      appendSelectedTrafficVolume(trafficVolumeId, trafficVolume);
    } else {
      setSelectedTrafficVolume(trafficVolumeId, trafficVolume);
    }

    // Close search results
    setShowSearchResults(false);
    setSearchQuery('');

    // Trigger map panning to traffic volume
    const event = new CustomEvent('traffic-volume-search-select', {
      detail: { trafficVolume, selectionApplied: true }
    });
    window.dispatchEvent(event);
  };

  const handleCollapsedSectorSelect = (collapsedSector: any) => {
    const sectorId = String(
      collapsedSector?.properties?.collapsed_sector ??
      collapsedSector?.properties?.traffic_volume_id ??
      ''
    ).trim();
    if (!sectorId) return;

    setAirspaceDisplayMode('es');
    const normalizedSector = {
      ...collapsedSector,
      properties: {
        ...(collapsedSector?.properties || {}),
        traffic_volume_id: sectorId,
        label: collapsedSector?.properties?.label ?? sectorId,
      }
    };
    setSelectedCollapsedSector(sectorId, normalizedSector);

    // Close search results
    setShowSearchResults(false);
    setSearchQuery('');

    // Reuse existing map search event with a normalized id property.
    const event = new CustomEvent('traffic-volume-search-select', {
      detail: { trafficVolume: normalizedSector, trafficVolumeId: sectorId, selectionApplied: true }
    });
    window.dispatchEvent(event);
  };

  const handleShowAgentSummary = (run: AgentRunRef) => {
    setAgentSummaryRun(run);
    setShowAgentSummary(true);
    setShowAgent(false);
  };

  const handleShowSolution = (solution: string) => {
    setAgentSolution(solution);
    setShowAgentSummary(true);
    setShowAgent(false);
  };

  const handleSearchBlur = () => {
    // Delay hiding to allow clicking on results
    setTimeout(() => {
      setShowSearchResults(false);
    }, 200);
  };

  return (
    <>
      <header className="absolute top-0 left-0 right-0 z-[2000] bg-gradient-to-b from-black to-transparent">
        <div className="flex items-center justify-between px-6 py-1">
          <div className="flex items-center space-x-3">
            <h1 className="text-xl font-bold text-white">Tailwind</h1>
            <span className="text-[0.6rem] font-bold uppercase text-green-400 bg-green-500/20 border border-green-500/30 rounded-full px-1.5 py-0.5 leading-none">
              Preview
            </span>
            <ServerTrafficBadge />
          </div>

          <div className="flex items-center space-x-4 xl:space-x-8">
            <nav className="flex items-center space-x-4 xl:space-x-6">
              <Link href="/" className={`${pathname === '/' ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors whitespace-nowrap`}>
                Monitoring
              </Link>
              {experimental && (
                <Link href="/predictions" className={`${pathname === '/predictions' ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors whitespace-nowrap`}>
                  Prediction
                </Link>
              )}
              <div className="hidden xl:block relative">
                <button
                  onClick={() => setShowDynamicRadDropdown(!showDynamicRadDropdown)}
                  className={`flex items-center gap-1.5 whitespace-nowrap ${dynamicRadActive ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors`}
                >
                  <span>Dynamic RAD</span>
                  <span className="text-[0.6rem] font-bold uppercase text-green-400 bg-green-500/20 border border-green-500/30 rounded-full px-1.5 py-0.5 leading-none">
                    New
                  </span>
                </button>
                {showDynamicRadDropdown && (
                  <div className="absolute left-0 top-full mt-2 w-52 glass-menu rounded-lg shadow-xl z-[2100]">
                    <Link
                      href="/dynamic-rad"
                      onClick={() => setShowDynamicRadDropdown(false)}
                      className={menuItemClass(pathname === '/dynamic-rad', true)}
                    >
                      Rule Impact and Editing
                    </Link>
                    {experimental && (
                      <Link
                        href="/rad-preview"
                        onClick={() => setShowDynamicRadDropdown(false)}
                        className={menuItemClass(pathname === '/rad-preview', true)}
                      >
                        RAD Library
                      </Link>
                    )}
                    {experimental && (
                      <Link
                        href="/complexity"
                        onClick={() => setShowDynamicRadDropdown(false)}
                        className={menuItemClass(pathname === '/complexity', true)}
                      >
                        Complexity
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* Always-visible links on xl+; hidden on smaller screens */}
              <div className="hidden xl:block relative">
                <button
                  onClick={() => setShowRerouteDropdown(!showRerouteDropdown)}
                  className={`${rerouteActive ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors whitespace-nowrap`}
                >
                  Reroute
                </button>
                {showRerouteDropdown && (
                  <div className="absolute left-0 top-full mt-2 w-52 glass-menu rounded-lg shadow-xl z-[2100]">
                    <Link
                      href="/reroute-scenarios"
                      onClick={() => setShowRerouteDropdown(false)}
                      className={menuItemClass(pathname === '/reroute-scenarios', true)}
                    >
                      Reroute Scenarios
                    </Link>
                    {experimental && (
                      <Link
                        href="/reroute"
                        onClick={() => setShowRerouteDropdown(false)}
                        className={menuItemClass(pathname === '/reroute', true)}
                      >
                        Free Reroutes
                      </Link>
                    )}
                  </div>
                )}
              </div>
              <div className="hidden xl:block relative">
                <button
                  onClick={() => setShowRegulationDropdown(!showRegulationDropdown)}
                  className={`${regulationActive ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors whitespace-nowrap`}
                >
                  Regulation
                </button>
                {showRegulationDropdown && (
                  <div className="absolute left-0 top-full mt-2 flex w-48 flex-col glass-menu rounded-lg shadow-xl z-[2100]">
                    <Link
                      href="/regulations"
                      onClick={() => setShowRegulationDropdown(false)}
                      className={menuItemClass(pathname === '/regulations')}
                    >
                      Regulation Design
                    </Link>
                    {experimental && (
                      <Link
                        href="/flows"
                        onClick={() => setShowRegulationDropdown(false)}
                        className={menuItemClass(Boolean(pathname?.startsWith('/flows')))}
                      >
                        Regulation Rate Tuning
                      </Link>
                    )}
                  </div>
                )}
              </div>
              <div className="hidden xl:block relative">
                <button
                  onClick={() => setShowAnalyticsDropdown(!showAnalyticsDropdown)}
                  className={`${analyticsActive ? 'text-blue-300' : 'text-white/80'} hover:text-white transition-colors whitespace-nowrap`}
                >
                  Analytics
                </button>
                {showAnalyticsDropdown && (
                  <div className="absolute left-0 top-full mt-2 flex w-56 flex-col glass-menu rounded-lg shadow-xl z-[2100]">
                    <Link
                      href="/original_count"
                      onClick={() => setShowAnalyticsDropdown(false)}
                      className={menuItemClass(Boolean(pathname?.includes('/original_count')))}
                    >
                      Current Occupancy
                    </Link>
                    <Link
                      href="/regulation-comparison"
                      onClick={() => setShowAnalyticsDropdown(false)}
                      className={menuItemClass(Boolean(pathname?.includes('/regulation-comparison')))}
                    >
                      Compare Regulations Plans
                    </Link>
                    {experimental && (
                      <Link
                        href="/solution-comparison"
                        onClick={() => setShowAnalyticsDropdown(false)}
                        className={menuItemClass(Boolean(pathname?.includes('/solution-comparison')))}
                      >
                        Compare DeepFlow Plans
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* Overflow "More" menu — visible only below xl */}
              <div className="xl:hidden relative">
                <button
                  onClick={() => setShowMoreMenu(!showMoreMenu)}
                  className="flex items-center gap-1 text-white/80 hover:text-white transition-colors whitespace-nowrap"
                >
                  More
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMoreMenu ? 'rotate-180' : ''}`} />
                </button>
                {showMoreMenu && (
                  <div className="absolute left-0 top-full mt-2 flex w-48 flex-col glass-menu rounded-lg shadow-xl z-[2100]">
                    <p className="px-4 pt-1 pb-0.5 text-xs text-[var(--menu-text-muted)] uppercase tracking-wide">Dynamic RAD</p>
                    <Link
                      href="/dynamic-rad"
                      onClick={() => setShowMoreMenu(false)}
                      className={menuItemClass(pathname === '/dynamic-rad', true)}
                    >
                      Rule Impact and Editing
                    </Link>
                    {experimental && (
                      <Link
                        href="/rad-preview"
                        onClick={() => setShowMoreMenu(false)}
                        className={menuItemClass(pathname === '/rad-preview', true)}
                      >
                        RAD Library
                        <span className="text-[0.6rem] font-bold uppercase text-green-400 bg-green-500/20 border border-green-500/30 rounded-full px-1.5 py-0.5 leading-none">
                          New
                        </span>
                      </Link>
                    )}
                    {experimental && (
                      <Link
                        href="/complexity"
                        onClick={() => setShowMoreMenu(false)}
                        className={menuItemClass(pathname === '/complexity')}
                      >
                        Complexity
                      </Link>
                    )}
                    <div className="mx-4 my-1 glass-menu-divider" />
                    <p className="px-4 pt-1 pb-0.5 text-xs text-[var(--menu-text-muted)] uppercase tracking-wide">Reroute</p>
                    <Link
                      href="/reroute-scenarios"
                      onClick={() => setShowMoreMenu(false)}
                      className={menuItemClass(pathname === '/reroute-scenarios')}
                    >
                      Reroute Scenarios
                    </Link>
                    {experimental && (
                      <Link
                        href="/reroute"
                        onClick={() => setShowMoreMenu(false)}
                        className={menuItemClass(pathname === '/reroute')}
                      >
                        Free Reroutes
                      </Link>
                    )}
                    <div className="mx-4 my-1 glass-menu-divider" />
                    <p className="px-4 pt-1 pb-0.5 text-xs text-[var(--menu-text-muted)] uppercase tracking-wide">Regulation</p>
                    <Link
                      href="/regulations"
                      onClick={() => setShowMoreMenu(false)}
                      className={menuItemClass(pathname === '/regulations')}
                    >
                      Regulation Design
                    </Link>
                    {experimental && (
                      <Link
                        href="/flows"
                        onClick={() => setShowMoreMenu(false)}
                        className={menuItemClass(Boolean(pathname?.startsWith('/flows')))}
                      >
                        DeepFlow
                      </Link>
                    )}
                    <div className="mx-4 my-1 glass-menu-divider" />
                    <p className="px-4 pt-1 pb-0.5 text-xs text-[var(--menu-text-muted)] uppercase tracking-wide">Analytics</p>
                    <Link
                      href="/original_count"
                      onClick={() => setShowMoreMenu(false)}
                      className={menuItemClass(Boolean(pathname?.includes('/original_count')))}
                    >
                      Current Occupancy
                    </Link>
                    <Link
                      href="/regulation-comparison"
                      onClick={() => setShowMoreMenu(false)}
                      className={menuItemClass(Boolean(pathname?.includes('/regulation-comparison')))}
                    >
                      Compare Regulations Plans
                    </Link>
                    {experimental && (
                      <Link
                        href="/solution-comparison"
                        onClick={() => setShowMoreMenu(false)}
                        className={menuItemClass(Boolean(pathname?.includes('/solution-comparison')))}
                      >
                        Compare DeepFlow Plans
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </nav>

            <div className="relative">
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyPress={handleSearchKeyPress}
                onBlur={handleSearchBlur}
                onFocus={() => searchQuery && setShowSearchResults(true)}
                className="w-44 pl-4 pr-14 py-2 glass-input backdrop-blur-sm rounded-full focus:outline-none focus:ring-2 focus:ring-white/30 focus:bg-[var(--panel-bg-muted)] transition-all"
              />
              <button
                type="button"
                onClick={() => {
                  setFlightQueryInitialPrompt(searchQuery);
                  setShowFlightQuery(true);
                  setShowSearchResults(false);
                }}
                className="absolute right-10 top-1/2 flex -translate-y-1/2 items-center justify-center text-[var(--panel-text-muted)] hover:text-white focus:text-white focus:outline-none"
                aria-label="Open flight query"
              >
                <ArrowUpRight width="18" height="18" strokeWidth="2" />
              </button>
              <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-[var(--panel-text-muted)]" />

              {showSearchResults && (
                <div className="absolute top-full mt-2 w-full glass-menu rounded-lg max-h-64 overflow-y-auto z-[2100]">
                  {isSearching ? (
                    <div className="flex items-center justify-center py-4">
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-[color:var(--menu-text)]"></div>
                      <span className="ml-2 text-sm text-[var(--menu-text-muted)]">Searching...</span>
                    </div>
                  ) : searchResults.length > 0 ? (
                    <div className="py-2">
                      {searchResults.map((result) => {
                        const flRange = result.type === 'traffic_volume'
                          ? formatFlightLevelRange(
                            result.trafficVolume.properties?.min_fl,
                            result.trafficVolume.properties?.max_fl
                          )
                          : result.type === 'collapsed_sector'
                            ? formatFlightLevelRange(
                              result.collapsedSector.properties?.min_fl,
                              result.collapsedSector.properties?.max_fl
                            )
                          : null;
                        return (
                          <button
                            key={result.id}
                            onClick={() => {
                              if (result.type === 'flight') {
                                handleFlightSelect(result.flight);
                              } else if (result.type === 'traffic_volume') {
                                handleTrafficVolumeSelect(result.trafficVolume);
                              } else {
                                handleCollapsedSectorSelect(result.collapsedSector);
                              }
                            }}
                            className="w-full px-4 py-3 text-left transition-colors border-b border-[var(--menu-border)] last:border-b-0 hover:bg-[var(--menu-hover-bg)]"
                          >
                            {result.type === 'flight' ? (
                              <>
                                <div className="text-sm font-medium text-[var(--menu-text)]">
                                  <span className="inline-block w-2 h-2 bg-blue-500 rounded-full mr-2"></span>
                                  {result.flight.flightId}
                                </div>
                                <div className="text-xs text-[var(--menu-text-muted)]">
                                  {result.flight.callSign && `Callsign: ${result.flight.callSign}`}
                                  {result.flight.origin && result.flight.destination &&
                                    ` • ${result.flight.origin} → ${result.flight.destination}`
                                  }
                                </div>
                              </>
                            ) : result.type === 'traffic_volume' ? (
                              <>
                                <div className="text-sm font-medium text-[var(--menu-text)]">
                                  <span className="inline-block w-2 h-2 bg-orange-500 rounded-full mr-2"></span>
                                  {result.trafficVolume.properties.traffic_volume_id}
                                </div>
                                <div className="text-xs text-[var(--menu-text-muted)]">
                                  Traffic Volume
                                  {flRange && ` • ${flRange}`}
                                  {result.trafficVolume.properties.airspace_id &&
                                    ` • ${result.trafficVolume.properties.airspace_id}`
                                  }
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="text-sm font-medium text-[var(--menu-text)]">
                                  <span className="inline-block w-2 h-2 bg-emerald-500 rounded-full mr-2"></span>
                                  {result.collapsedSector.properties.collapsed_sector}
                                </div>
                                <div className="text-xs text-[var(--menu-text-muted)]">
                                  Collapsed Sector
                                  {flRange && ` • ${flRange}`}
                                </div>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-4 px-4 text-sm text-[var(--menu-text-muted)]">
                      No {restrictTrafficVolumeSearch ? "flights or collapsed sectors" : "flights, traffic volumes, or collapsed sectors"} found matching &ldquo;{searchQuery}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center space-x-3 px-3 py-2 rounded-lg hover:bg-[var(--panel-bg-muted)] transition-colors"
              >
                <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                  <span className="text-white font-medium text-sm">NO</span>
                </div>
                <div className="text-left">
                  <div className="text-xs text-white/60">Welcome back, Chef!</div>
                  <div className="text-sm text-white font-medium">{user?.displayName ? (user?.organization ? `${user.displayName} (${user.organization})` : user.displayName) : 'Network Operator'}</div>
                </div>
              </button>

              {showDropdown && (
                <div className="absolute right-0 top-full mt-2 w-56 glass-menu rounded-lg shadow-xl z-[2100]">
                  <button
                    onClick={async () => {
                      clearResourceCaches();
                      clearResourceDate();
                      window.localStorage.removeItem("flow-kitchen-region-banner-dismissed");
                      resetAll();
                      setTrafficVolumes([]);
                      setCollapsedSectors([]);
                      setSearchResults([]);
                      setShowSearchResults(false);
                      setShowDropdown(false);
                      router.replace('/select-date?reason=missing');
                    }}
                    className="w-full px-4 py-3 text-left text-sm transition-colors rounded-lg hover:bg-[var(--menu-hover-bg)]"
                  >
                    Clear Cache
                  </button>
                  <button
                    onClick={() => {
                      setShowDropdown(false);
                      setShowSettings(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm transition-colors rounded-lg hover:bg-[var(--menu-hover-bg)] flex items-center justify-between"
                  >
                    <span>Settings</span>
                    <Settings className="h-4 w-4 glass-menu-muted" strokeWidth="1.8" />
                  </button>
                  <button
                    onClick={() => {
                      setShowDropdown(false);
                      setShowReleaseNotes(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm transition-colors rounded-lg hover:bg-[var(--menu-hover-bg)]"
                  >
                    Show Release Notes
                  </button>
                  <button
                    onClick={() => {
                      setShowDropdown(false);
                      setShowSystemCredits(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm transition-colors rounded-lg hover:bg-[var(--menu-hover-bg)]"
                  >
                    System Components
                  </button>
                  <button
                    onClick={() => {
                      setShowDropdown(false);
                      logout();
                      router.push('/login');
                    }}
                    className="w-full px-4 py-3 text-left text-sm transition-colors rounded-lg hover:bg-[var(--menu-hover-bg)]"
                  >
                    Sign Out
                  </button>
                  <div className="mx-4 my-2 glass-menu-divider" />
                  <div className="px-4 pb-3 text-xs glass-menu-muted">
                    Version {APP_VERSION} ({VERSION_CODENAME})
                  </div>
                </div>
              )}
            </div>

            <div className="relative group">
              <button
                onClick={() => setShowAgent(true)}
                className="text-white/90 hover:text-white focus:outline-none transition-colors"
                aria-label="Ask Agent"
              >
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M19.9801 9.0625L20.7301 9.06545V9.0625H19.9801ZM4.01995 9.0625H3.26994L3.26995 9.06545L4.01995 9.0625ZM19.0993 10.6602L18.5268 11.1447L18.6114 11.2447L18.725 11.3101L19.0993 10.6602ZM18.8279 9.39546C18.494 9.15031 18.0246 9.22224 17.7795 9.55611C17.5343 9.88999 17.6063 10.3594 17.9401 10.6045L18.8279 9.39546ZM4.01994 15L3.26994 15V15H4.01994ZM6.05987 10.6045C6.39375 10.3594 6.46568 9.88999 6.22053 9.55612C5.97538 9.22224 5.50598 9.15031 5.1721 9.39546L6.05987 10.6045ZM12 5.65636C11.2279 5.65636 10.7904 5.69743 10.4437 5.74003C10.1041 5.78176 9.93161 5.8125 9.60601 5.8125V7.3125C10.0465 7.3125 10.3308 7.26518 10.6266 7.22883C10.9153 7.19336 11.2918 7.15636 12 7.15636V5.65636ZM12 7.15636C12.7083 7.15636 13.0847 7.19336 13.3734 7.22883C13.6692 7.26518 13.9536 7.3125 14.394 7.3125V5.8125C14.0684 5.8125 13.896 5.78176 13.5563 5.74003C13.2097 5.69743 12.7721 5.65636 12 5.65636V7.15636ZM14.394 7.3125C14.6069 7.3125 14.8057 7.25192 14.9494 7.19867C15.1051 7.14099 15.2662 7.06473 15.4208 6.98509C15.7257 6.82803 16.0797 6.61814 16.4042 6.43125C16.7431 6.23612 17.064 6.0575 17.3512 5.92771C17.6589 5.78868 17.8349 5.75011 17.9053 5.75011V4.25011C17.4968 4.25011 17.0743 4.40685 16.7336 4.56076C16.3725 4.72392 15.9951 4.9359 15.6557 5.13136C15.3019 5.33508 14.9976 5.51578 14.7338 5.65167C14.6041 5.7185 14.5034 5.7643 14.4284 5.79206C14.3415 5.82426 14.3408 5.8125 14.394 5.8125V7.3125ZM17.9053 5.75011C18.2495 5.75011 18.58 5.85266 18.8122 6.0527C19.0237 6.23486 19.2301 6.56231 19.2301 7.18761H20.7301C20.7301 6.18792 20.3778 5.42162 19.7913 4.91628C19.2255 4.42882 18.5186 4.25011 17.9053 4.25011V5.75011ZM19.2301 7.18761V9.0625H20.7301V7.18761H19.2301ZM9.60601 5.8125C9.65925 5.8125 9.65855 5.82426 9.57164 5.79206C9.49668 5.7643 9.39595 5.71849 9.26624 5.65166C9.00249 5.51576 8.69813 5.33504 8.34437 5.13132C8.00493 4.93584 7.62754 4.72384 7.26643 4.56067C6.92577 4.40675 6.5032 4.25 6.09476 4.25V5.75C6.16512 5.75 6.34105 5.78856 6.64878 5.92761C6.93605 6.05741 7.25693 6.23603 7.5958 6.43118C7.92035 6.61808 8.27434 6.82799 8.57919 6.98506C8.73377 7.06471 8.89488 7.14098 9.05059 7.19866C9.19436 7.25191 9.39317 7.3125 9.60601 7.3125V5.8125ZM6.09476 4.25C5.48139 4.25 4.77453 4.42871 4.20872 4.91616C3.62216 5.4215 3.26995 6.18781 3.26995 7.1875H4.76995C4.76995 6.56219 4.97634 6.23475 5.18778 6.05259C5.41998 5.85254 5.75053 5.75 6.09476 5.75V4.25ZM3.26995 7.1875V9.0625H4.76995V7.1875H3.26995ZM12 20.75C13.431 20.75 15.5401 20.4654 17.3209 19.6462C19.1035 18.8262 20.7301 17.3734 20.7301 15H19.2301C19.2301 16.5328 18.2232 17.58 16.694 18.2835C15.1631 18.9877 13.2822 19.25 12 19.25V20.75ZM19.6719 10.1758C19.437 9.89818 19.1575 9.63749 18.8279 9.39546L17.9401 10.6045C18.1808 10.7813 18.3726 10.9625 18.5268 11.1447L19.6719 10.1758ZM19.2301 9.05955C19.2293 9.25778 19.1888 9.67007 19.0916 9.95501C19.0374 10.1139 19.0062 10.1101 19.0627 10.0649C19.1075 10.0289 19.1902 9.98403 19.3002 9.97847C19.4051 9.97317 19.468 10.007 19.4737 10.0103L18.725 11.3101C18.9057 11.4142 19.1272 11.4891 19.3759 11.4766C19.6297 11.4637 19.8412 11.3633 20.0013 11.2349C20.2881 11.0048 20.4331 10.6686 20.5113 10.4392C20.679 9.94758 20.7289 9.35941 20.7301 9.06545L19.2301 9.05955ZM12 19.25C10.7178 19.25 8.83685 18.9877 7.30594 18.2835C5.7768 17.5801 4.76994 16.5328 4.76994 15H3.26994C3.26994 17.3734 4.89649 18.8262 6.67907 19.6462C8.45988 20.4654 10.5689 20.75 12 20.75V19.25ZM4.76994 15C4.76994 14.2119 4.71349 13.5629 4.7889 12.8724C4.85939 12.227 5.04214 11.6541 5.47321 11.1447L4.32811 10.1758C3.64728 10.9804 3.38966 11.8682 3.29777 12.7095C3.2108 13.5058 3.26994 14.3696 3.26994 15L4.76994 15ZM5.47321 11.1447C5.62738 10.9625 5.81916 10.7813 6.05987 10.6045L5.1721 9.39546C4.84248 9.63749 4.56299 9.89818 4.32811 10.1758L5.47321 11.1447ZM3.26995 9.06545C3.27111 9.35941 3.32101 9.94757 3.48871 10.4392C3.56694 10.6686 3.71186 11.0048 3.99873 11.2349C4.15878 11.3633 4.3703 11.4637 4.62412 11.4766C4.87277 11.4891 5.0943 11.4142 5.27501 11.3101L4.52631 10.0103C4.53204 10.007 4.59487 9.97317 4.69976 9.97847C4.80981 9.98403 4.89252 10.0289 4.93734 10.0649C4.99376 10.1101 4.96261 10.1139 4.9084 9.95501C4.81121 9.67007 4.77072 9.25778 4.76994 9.05955L3.26995 9.06545Z" fill="currentColor" />
                  <path d="M12.826 16C12.826 16.1726 12.465 16.3125 12.0196 16.3125C11.5742 16.3125 11.2131 16.1726 11.2131 16C11.2131 15.8274 11.5742 15.6875 12.0196 15.6875C12.465 15.6875 12.826 15.8274 12.826 16Z" stroke="currentColor" strokeWidth="1" />
                  <path d="M15.5 13.5938C15.5 14.0252 15.2834 14.375 15.0161 14.375C14.7489 14.375 14.5323 14.0252 14.5323 13.5938C14.5323 13.1623 14.7489 12.8125 15.0161 12.8125C15.2834 12.8125 15.5 13.1623 15.5 13.5938Z" stroke="currentColor" strokeWidth="1" />
                  <path d="M9.5 13.5938C9.5 14.0252 9.28336 14.375 9.01613 14.375C8.74889 14.375 8.53226 14.0252 8.53226 13.5938C8.53226 13.1623 8.74889 12.8125 9.01613 12.8125C9.28336 12.8125 9.5 13.1623 9.5 13.5938Z" stroke="currentColor" strokeWidth="1" />
                  <path d="M22.0004 15.4688C21.5165 15.1562 19.4197 14.375 18.6133 14.375" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M20.3871 17.9688C19.9033 17.6562 18.7742 16.875 17.9678 16.875" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M2 15.4688C2.48387 15.1562 4.58065 14.375 5.3871 14.375" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M3.61279 17.9688C4.09667 17.6562 5.2257 16.875 6.03215 16.875" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
              <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-2 px-2 py-1 text-xs rounded-md bg-black/80 text-white opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap shadow-lg">
                Agent
              </div>
            </div>
          </div>
        </div>
      </header>
      <AgentModal
        open={showAgent}
        onClose={() => setShowAgent(false)}
        onShowSummary={handleShowAgentSummary}
        onShowSolution={handleShowSolution}
      />
      <AgentResultSummaryDialog
        open={showAgentSummary}
        onClose={() => {
          setShowAgentSummary(false);
          setAgentSummaryRun(null);
          setAgentSolution(null);
        }}
        initialRun={agentSummaryRun}
        initialSolution={agentSolution}
      />
      <FlightQueryDialog
        open={showFlightQuery}
        onClose={() => setShowFlightQuery(false)}
        initialPrompt={flightQueryInitialPrompt}
        fullScreen
      />
      <ReleaseNotesDialog
        open={showReleaseNotes}
        onClose={() => setShowReleaseNotes(false)}
      />
      <SystemCreditsDialog
        open={showSystemCredits}
        onClose={() => setShowSystemCredits(false)}
      />
      <SettingsDialog
        open={showSettings}
        onClose={() => setShowSettings(false)}
        trafficVolumes={trafficVolumes}
      />
    </>
  );
}
