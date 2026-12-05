"use client";
import { REFUND_NOTICE_HOURS } from '@/lib/refund-policy';
import {CustomerTopbar, CustomerNav} from "../_components/CustomerHeader";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { matchesRouteSearch } from '@/lib/route-search';
import { useCatalogue, today } from './useCatalogue';
import styles from "./page.module.css";
import bannerImage from '../../public/images/funtrip/banner-4.png';
import daNangImage from '../../public/images/funtrip/da-nang.png';

const BANNER_IMAGE: string = bannerImage.src;

const PROMOTION_PAGES = [
 [{id:'km1',title:'Đi chơi lễ đã có Funtrip — Đặt vé Funtrip ngay',image:'/images/funtrip/banner-9.png'},
  {id:'km2',title:'Nhà xe mới — Deal cực hời',image:'/images/funtrip/banner-3.png'},
  {id:'km3',title:'Đi chơi lễ đã có Funtrip',image:'/images/funtrip/banner-8.png'}],
 [{id:'km4',title:'Về quê đón Tết 2027',image:'/images/funtrip/banner-10.png'},
  {id:'km5',title:'Đặt vé xe khách — Cơ hội nhận 10 chỉ vàng',image:'/images/funtrip/banner-11.png'},
  {id:'km6',title:'Vi vu Việt Nam cùng Funtrip',image:'/images/funtrip/banner-12.png'}],
];
const JOURNEY_PHOTOS = [
 {name:'Đà Lạt',image:'/images/funtrip/da-lat.jpg',caption:'Chạm vào bình yên'},
 {name:'Sa Pa',image:'/images/funtrip/sa-pa.jpg',caption:'Hẹn cùng mây núi'},
 {name:'Cần Thơ',image:'/images/funtrip/can-tho.jpg',caption:'Thương miền sông nước'},
 {name:'Hà Nội',image:'/images/funtrip/ha-noi.jpg',caption:'Một góc thân quen'},
];

interface BusTrip {
  id: string;
  date: string;
  from: string;
  to: string;
  fromStation: string;
  toStation: string;
  departTime: string;
  arriveTime: string;
  durationShort: string;
  distance: string;
  busCategory: "Ghế" | "Giường" | "Limousine";
  busLabel: string;
  rowPositions: string[];
  decks: string[];
  price: number;
  availableSeats: number;
  note: string;
}

const TIME_SLOTS = [
  { id: "00-06", label: "Sáng sớm 00:00 - 06:00", start: 0, end: 6 },
  { id: "06-12", label: "Buổi sáng 06:00 - 12:00", start: 6, end: 12 },
  { id: "12-18", label: "Buổi chiều 12:00 - 18:00", start: 12, end: 18 },
  { id: "18-24", label: "Buổi tối 18:00 - 24:00", start: 18, end: 24 },
];

const BUS_TYPES: Array<"Ghế" | "Giường" | "Limousine"> = [
  "Ghế",
  "Giường",
  "Limousine",
];
const ROW_POSITIONS = ["Hàng đầu", "Hàng giữa", "Hàng cuối"];
const DECK_OPTIONS = ["Tầng trên", "Tầng dưới"];

function getVietnameseDayOfWeek(dateStr: string): string {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return "";
  const date = new Date(year, month - 1, day);
  const days = [
    "Chủ nhật",
    "Thứ 2",
    "Thứ 3",
    "Thứ 4",
    "Thứ 5",
    "Thứ 6",
    "Thứ 7",
  ];
  return days[date.getDay()] || "";
}

function toggleArrayItem<T>(list: T[], item: T): T[] {
  return list.includes(item)
    ? list.filter((x) => x !== item)
    : [...list, item];
}

export default function HomePage() {
  const params = useSearchParams(), from = params.get('from')?.trim() ?? '', to = params.get('to')?.trim() ?? '';
  return <HomeContent key={JSON.stringify([from, to])} initialFrom={from} initialTo={to} />;
}

function HomeContent({ initialFrom, initialTo }: { initialFrom: string; initialTo: string }) {
  const router = useRouter();
  const { data, error: catalogueError, loading } = useCatalogue();
  const STATIONS = Array.from(new Set(data.routes.flatMap(r => [r.from, r.to]))).sort();
  const liveTrips: BusTrip[] = data.trips.map(t => {
    const r = data.routes.find(r => r.id === t.route)!;
    const v = data.vehicles.find(v => v.id === t.vehicle)!;
    const minutes = Number(r?.duration ?? 0);
    return { id: t.id, date: t.depart.slice(0,10), from: r?.from ?? '', to: r?.to ?? '',
      fromStation: r?.from ?? '', toStation: r?.to ?? '', departTime: t.depart.slice(11,16), arriveTime: t.arrive.slice(11,16),
      durationShort: `${Math.floor(minutes/60)} giờ ${minutes%60 ? `${minutes%60} phút` : ''}`, distance: `${r?.distance ?? ''} km`,
      busCategory: v?.type === 'Giường nằm' ? 'Giường' : v?.type === 'Ghế ngồi' ? 'Ghế' : 'Limousine', busLabel: v?.type ?? '',
      rowPositions: ['Hàng đầu','Hàng giữa','Hàng cuối'], decks: Number(v?.floors) > 1 ? ['Tầng trên','Tầng dưới'] : ['Tầng dưới'],
      price: Number(t.base) + Number(t.fee), availableSeats: Math.max(0,Number(v?.capacity ?? 0) - data.occupied.filter(o => o.trip === t.id).length),
      note: 'Vui lòng có mặt trước giờ khởi hành 15 phút để làm thủ tục.' };
  });
  const POPULAR_ROUTES = Array.from(new Set(data.routes.map(r => r.from))).slice(0,3).map(origin => ({origin,
    image: origin.includes('Miền Đông') ? '/images/funtrip/tp-hcm.jpg' : origin.includes('Miền Tây') ? '/images/funtrip/tp-hcm-2.jpg' : origin.includes('Đà Nẵng') ? daNangImage.src : '/images/funtrip/ha-noi-city.jpg',
    destinations: data.routes.filter(r => r.from === origin).slice(0,3).map(r => {const t = liveTrips.find(t => t.from === r.from && t.to === r.to);return {to:r.to,info:`${r.distance} km - ${Number(r.duration)/60} giờ`,price:t ? `${t.price.toLocaleString('vi-VN')}đ` : 'Xem lịch trình'};})}));

  const [tripType, setTripType] = useState<"oneway" | "roundtrip">("oneway");
  const [fromStation, setFromStation] = useState(initialFrom);
  const [toStation, setToStation] = useState(initialTo);
  const [departDate, setDepartDate] = useState(today);
  const [returnDate, setReturnDate] = useState(today);
  const minimumDate = today();
  const [ticketCount, setTicketCount] = useState("1");
  const [promoPage, setPromoPage] = useState(0);

  // Trạng thái hiển thị khu vực kết quả sau khi bấm "Tìm chuyến xe"
  const [showResults, setShowResults] = useState(Boolean(initialFrom || initialTo));

  // Bộ lọc tìm kiếm bên trái
  const [selectedTimeSlots, setSelectedTimeSlots] = useState<string[]>([]);
  const [selectedBusTypes, setSelectedBusTypes] = useState<string[]>([]);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [selectedDecks, setSelectedDecks] = useState<string[]>([]);

  // Sắp xếp danh sách chuyến
  const [sortBy, setSortBy] = useState<"price" | "time" | "seats">("price");

  // Tab mở rộng bên dưới từng thẻ chuyến xe
  const [expandedCardTab, setExpandedCardTab] = useState<{
    tripId: string;
    tab: "seats" | "schedule" | "transfer" | "policy";
  } | null>(null);

  const [recentSearches, setRecentSearches] = useState<{from:string;to:string;date:string;labelDate:string}[]>([]);

  const [searchedRoute, setSearchedRoute] = useState({
    from: initialFrom,
    to: initialTo,
  });

  // Scroll after the catalogue has settled when returning to a home section.
  useEffect(() => {
    if (loading) return;
    const section = window.location.hash.slice(1);
    if (section !== 'tuyen-pho-bien' && section !== 'khuyen-mai') return;
    document.getElementById(section)?.scrollIntoView({ block: 'start' });
  }, [loading]);

  // Wait for the trips before scrolling to results, including searches with only one endpoint.
  useEffect(() => {
    if (loading || (!initialFrom && !initialTo)) return;
    document.getElementById('ket-qua')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [initialFrom, initialTo, loading]);

  const handleSwap = () => {
    setFromStation(toStation);
    setToStation(fromStation);
  };

  const scrollToResults = () => {
    setTimeout(() => {
      const el = document.getElementById("ket-qua");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!departDate || departDate < today()) { setDepartDate(today()); return; }
    setSearchedRoute({ from: fromStation, to: toStation });
    setShowResults(true);
    setExpandedCardTab(null);

    const [y, m, d] = departDate.split("-");
    const formattedLabel = `${d}/${m}/${y}`;

    setRecentSearches((prev) => {
      const exists = prev.some(
        (item) =>
          item.from === fromStation &&
          item.to === toStation &&
          item.date === departDate
      );
      if (exists) return prev;
      return [
        {
          from: fromStation,
          to: toStation,
          date: departDate,
          labelDate: formattedLabel,
        },
        ...prev,
      ].slice(0, 3);
    });

    scrollToResults();
  };

  const handleSelectPopularRoute = (from: string, to: string) => {
    setFromStation(from);
    setToStation(to);
    setSearchedRoute({ from, to });
    setShowResults(true);
    setExpandedCardTab(null);
    scrollToResults();
  };

  const handleClearFilters = () => {
    setSelectedTimeSlots([]);
    setSelectedBusTypes([]);
    setSelectedRows([]);
    setSelectedDecks([]);
  };

  const hasActiveFilters =
    selectedTimeSlots.length > 0 ||
    selectedBusTypes.length > 0 ||
    selectedRows.length > 0 ||
    selectedDecks.length > 0;

  // Lọc và sắp xếp danh sách chuyến xe
  const filteredAndSortedTrips = (() => {
    const byRoute = liveTrips.filter(
      (t) => matchesRouteSearch(t.from, searchedRoute.from) && matchesRouteSearch(t.to, searchedRoute.to) && t.date === departDate && t.availableSeats >= Number(ticketCount)
    );

    const filtered = byRoute.filter((trip) => {
      // Lọc theo giờ đi
      if (selectedTimeSlots.length > 0) {
        const hour = Number(trip.departTime.split(":")[0]);
        const matchTime = selectedTimeSlots.some((slotId) => {
          const slot = TIME_SLOTS.find((s) => s.id === slotId);
          return slot ? hour >= slot.start && hour < slot.end : false;
        });
        if (!matchTime) return false;
      }

      // Lọc theo loại xe
      if (
        selectedBusTypes.length > 0 &&
        !selectedBusTypes.includes(trip.busCategory)
      ) {
        return false;
      }

      // Lọc theo hàng ghế
      if (
        selectedRows.length > 0 &&
        !selectedRows.some((r) => trip.rowPositions.includes(r))
      ) {
        return false;
      }

      // Lọc theo tầng
      if (
        selectedDecks.length > 0 &&
        !selectedDecks.some((d) => trip.decks.includes(d))
      ) {
        return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "price") return a.price - b.price;
      if (sortBy === "seats") return b.availableSeats - a.availableSeats;
      return a.departTime.localeCompare(b.departTime);
    });
  })();

  const toggleCardDetailTab = (
    tripId: string,
    tab: "seats" | "schedule" | "transfer" | "policy"
  ) => {
    setExpandedCardTab((prev) =>
      prev && prev.tripId === tripId && prev.tab === tab
        ? null
        : { tripId, tab }
    );
  };

  return (
    <div className={styles.pageWrapper}>
      {/* 1. HEADER XANH NAVY & MENU ĐIỀU HƯỚNG */}
      <header className={styles.heroHeader}>
        <CustomerTopbar search />

        <CustomerNav active="home" />
      </header>

      {/* 2. BANNER CHÍNH & KHUNG TÌM KIẾM */}
      <main className={styles.mainContainer}>
        {catalogueError && <p className="ft-public-alert" role="alert">{catalogueError}</p>}
        {loading && <p role="status">Đang tải lịch trình...</p>}
        <div className={styles.promoBanner}>
          {BANNER_IMAGE ? (
            <Image width={bannerImage.width} height={bannerImage.height} sizes="(max-width: 1160px) 100vw, 1120px" loading="eager" fetchPriority="high"
              src={BANNER_IMAGE}
              alt="FunTrip - Đặt vé xe khách"
              className={styles.bannerFullImg}
            />
          ) : (
            <div className={styles.bannerPlaceholder}>
              <span>Chưa có đường dẫn ảnh banner</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSearch} className={styles.searchCard}>
          <div className={styles.searchCardTop}>
            <div className={styles.tripTypeGroup}>
              <label
                className={`${styles.radioLabel} ${
                  tripType === "oneway" ? styles.radioLabelActive : ""
                }`}
              >
                <input
                  type="radio"
                  name="tripType"
                  checked={tripType === "oneway"}
                  onChange={() => setTripType("oneway")}
                  className={styles.radioInput}
                />
                Một chiều
              </label>

              <label
                className={`${styles.radioLabel} ${
                  tripType === "roundtrip" ? styles.radioLabelActive : ""
                }`}
              >
                <input
                  type="radio"
                  name="tripType"
                  checked={tripType === "roundtrip"}
                  disabled title="Đặt từng chiều riêng" onChange={() => setTripType("roundtrip")}
                  className={styles.radioInput}
                />
                Khứ hồi (đặt từng chiều)
              </label>
            </div>

            <a href="#" className={styles.guideLink}>
              Hướng dẫn mua vé
            </a>
          </div>

          <div
            className={`${styles.searchGrid} ${
              tripType === "roundtrip" ? styles.searchGridRoundTrip : ""
            }`}
          >
            <div className={styles.routePairWrapper}>
              <div className={styles.inputBox}>
                <span className={styles.inputLabel}>Điểm đi</span>
                <select
                  value={fromStation}
                  onChange={(e) => setFromStation(e.target.value)}
                  className={styles.selectField}
                >
                  <option value="">Tất cả bến xe</option>
                  {fromStation && !STATIONS.includes(fromStation) && <option value={fromStation}>{fromStation}</option>}
                  {STATIONS.map((station) => (
                    <option key={station} value={station}>
                      {station}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleSwap}
                title="Đảo điểm đi và điểm đến"
                className={styles.swapButton}
              >
                ⇄
              </button>

              <div className={styles.inputBox}>
                <span className={styles.inputLabel}>Điểm đến</span>
                <select
                  value={toStation}
                  onChange={(e) => setToStation(e.target.value)}
                  className={styles.selectField}
                >
                  <option value="">Tất cả bến xe</option>
                  {toStation && !STATIONS.includes(toStation) && <option value={toStation}>{toStation}</option>}
                  {STATIONS.map((station) => (
                    <option key={station} value={station}>
                      {station}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.inputBox}>
              <span className={styles.inputLabel}>Ngày đi</span>
              <input
                type="date"
                aria-label="Ngày đi"
                required
                min={minimumDate}
                value={departDate}
                onChange={(e) => setDepartDate(e.target.value)}
                onBlur={(e) => { if (e.target.value && e.target.value < today()) setDepartDate(today()); }}
                className={styles.dateInput}
              />
              <span className={styles.dayOfWeekText}>
                {getVietnameseDayOfWeek(departDate)}
              </span>
            </div>

            {tripType === "roundtrip" && (
              <div className={styles.inputBox}>
                <span className={styles.inputLabel}>Ngày về</span>
                <input
                  type="date"
                  aria-label="Ngày về"
                  required
                  min={departDate > minimumDate ? departDate : minimumDate}
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  onBlur={(e) => { const earliest = departDate > today() ? departDate : today(); if (e.target.value && e.target.value < earliest) setReturnDate(earliest); }}
                  className={styles.dateInput}
                />
                <span className={styles.dayOfWeekText}>
                  {getVietnameseDayOfWeek(returnDate)}
                </span>
              </div>
            )}

            <div className={styles.inputBox}>
              <span className={styles.inputLabel}>Số vé</span>
              <select
                value={ticketCount}
                onChange={(e) => setTicketCount(e.target.value)}
                className={styles.selectField}
              >
                {[1, 2, 3, 4, 5].map((num) => (
                  <option key={num} value={num}>
                    {num}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={styles.recentSection}>
            <div className={styles.recentTitle}>Tìm kiếm gần đây</div>
            <div className={styles.recentList}>
              {recentSearches.filter(item => item.date >= minimumDate).map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setFromStation(item.from);
                    setToStation(item.to);
                    setDepartDate(item.date);
                    setSearchedRoute({ from: item.from, to: item.to });
                    setShowResults(true);
                    scrollToResults();
                  }}
                  className={styles.recentChip}
                >
                  <div className={styles.recentRoute}>
                    {item.from} - {item.to}
                  </div>
                  <div className={styles.recentDate}>{item.labelDate}</div>
                </button>
              ))}
            </div>
          </div>

          <div className={styles.searchSubmitWrapper}>
            <button type="submit" className={styles.searchSubmitBtn}>
              Tìm chuyến xe
            </button>
          </div>
        </form>

        {/* 3. KẾT QUẢ TÌM KIẾM 2 CỘT (HIỆN RA KHI ẤN "TÌM CHUYẾN XE") */}
        {showResults && (
          <section id="ket-qua" className={styles.searchResultsLayout}>
            {/* CỘT TRÁI: BỘ LỌC TÌM KIẾM */}
            <aside className={styles.filterSidebar}>
              <div className={styles.filterHeader}>
                <h3 className={styles.filterMainTitle}>BỘ LỌC TÌM KIẾM</h3>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  disabled={!hasActiveFilters}
                  className={`${styles.clearFilterBtn} ${
                    hasActiveFilters ? styles.clearFilterActive : ""
                  }`}
                >
                  <span>Bỏ lọc</span>
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                  </svg>
                </button>
              </div>

              {/* Nhóm 1: Giờ đi */}
              <div className={styles.filterGroup}>
                <div className={styles.filterGroupTitle}>Giờ đi</div>
                <div className={styles.checkboxList}>
                  {TIME_SLOTS.map((slot) => {
                    const checked = selectedTimeSlots.includes(slot.id);
                    return (
                      <label
                        key={slot.id}
                        className={`${styles.checkboxRow} ${
                          checked ? styles.checkboxRowActive : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedTimeSlots((prev) =>
                              toggleArrayItem(prev, slot.id)
                            )
                          }
                          className={styles.checkboxInput}
                        />
                        <span>{slot.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Nhóm 2: Loại xe */}
              <div className={styles.filterGroup}>
                <div className={styles.filterGroupTitle}>Loại xe</div>
                <div className={styles.pillGroup}>
                  {BUS_TYPES.map((type) => {
                    const active = selectedBusTypes.includes(type);
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() =>
                          setSelectedBusTypes((prev) =>
                            toggleArrayItem(prev, type)
                          )
                        }
                        className={`${styles.filterPill} ${
                          active ? styles.filterPillActive : ""
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nhóm 3: Hàng ghế */}
              <div className={styles.filterGroup}>
                <div className={styles.filterGroupTitle}>Hàng ghế</div>
                <div className={styles.pillGroup}>
                  {ROW_POSITIONS.map((row) => {
                    const active = selectedRows.includes(row);
                    return (
                      <button
                        key={row}
                        type="button"
                        onClick={() =>
                          setSelectedRows((prev) => toggleArrayItem(prev, row))
                        }
                        className={`${styles.filterPill} ${
                          active ? styles.filterPillActive : ""
                        }`}
                      >
                        {row}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nhóm 4: Tầng */}
              <div className={styles.filterGroup}>
                <div className={styles.filterGroupTitle}>Tầng</div>
                <div className={styles.pillGroup}>
                  {DECK_OPTIONS.map((deck) => {
                    const active = selectedDecks.includes(deck);
                    return (
                      <button
                        key={deck}
                        type="button"
                        onClick={() =>
                          setSelectedDecks((prev) =>
                            toggleArrayItem(prev, deck)
                          )
                        }
                        className={`${styles.filterPill} ${
                          active ? styles.filterPillActive : ""
                        }`}
                      >
                        {deck}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            {/* CỘT PHẢI: TIÊU ĐỀ TUYẾN, THANH SẮP XẾP & DANH SÁCH CHUYẾN XE */}
            <div className={styles.resultsColumn}>
              <div className={styles.routeResultHeader}>
                <h2 className={styles.routeResultTitle}>
                  {searchedRoute.from || 'Tất cả điểm đi'} - {searchedRoute.to || 'Tất cả điểm đến'} (
                  {filteredAndSortedTrips.length})
                </h2>

                {/* Thanh nút sắp xếp nhanh */}
                <div className={styles.sortBar}>
                  <button
                    type="button"
                    onClick={() => setSortBy("price")}
                    className={`${styles.sortPill} ${
                      sortBy === "price" ? styles.sortPillActive : ""
                    }`}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7v10M9.5 9.5a2.5 2.5 0 015 0c0 2.5-5 2-5 4.5a2.5 2.5 0 005 0" />
                    </svg>
                    <span>Giá rẻ bất ngờ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSortBy("time")}
                    className={`${styles.sortPill} ${
                      sortBy === "time" ? styles.sortPillActive : ""
                    }`}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="12" cy="12" r="9" />
                      <polyline points="12 7 12 12 15 14" />
                    </svg>
                    <span>Giờ khởi hành</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSortBy("seats")}
                    className={`${styles.sortPill} ${
                      sortBy === "seats" ? styles.sortPillActive : ""
                    }`}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M7 4v11a2 2 0 002 2h7l2 4" />
                      <path d="M7 12h7" />
                    </svg>
                    <span>Ghế trống</span>
                  </button>
                </div>
              </div>

              {/* Danh sách thẻ chuyến xe */}
              {filteredAndSortedTrips.length === 0 ? (
                <div className={styles.emptyTripCard}>
                  <p>
                    Không tìm thấy chuyến xe phù hợp với điều kiện lọc hiện tại.
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className={styles.resetFilterAction}
                    >
                      Xóa bộ lọc để xem tất cả chuyến
                    </button>
                  )}
                </div>
              ) : (
                filteredAndSortedTrips.map((trip) => {
                  const isExpanded = expandedCardTab?.tripId === trip.id;

                  return (
                    <div key={trip.id} className={styles.detailedTripCard}>
                      {/* Phần trên: Mốc giờ, quãng đường, loại xe và giá vé */}
                      <div className={styles.cardTopRow}>
                        <div className={styles.timelineBlock}>
                          <div className={styles.timeLineGraphic}>
                            <span className={styles.bigTime}>
                              {trip.departTime}
                            </span>

                            {/* Điểm đi chấm tròn xanh lá */}
                            <span className={styles.originDot} />

                            <div className={styles.durationConnector}>
                              <span className={styles.durationTopLabel}>
                                {trip.durationShort} - {trip.distance}
                              </span>
                              <div className={styles.dottedTrack} />
                              <span className={styles.timezoneSubLabel}>
                                (Giờ địa phương)
                              </span>
                            </div>

                            {/* Điểm đến biểu tượng ghim xanh dương */}
                            <span className={styles.destPin}>
                              <svg
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                              >
                                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
                              </svg>
                            </span>

                            <span className={styles.bigTime}>
                              {trip.arriveTime}
                            </span>
                          </div>

                          {/* Tên bến xe đi & đến */}
                          <div className={styles.stationsSubRow}>
                            <div>
                              <div className={styles.stationName}>
                                {trip.fromStation}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleCardDetailTab(trip.id, "policy")
                                }
                                className={styles.noteTrigger}
                              >
                                Lưu ý: {trip.note}
                              </button>
                            </div>

                            <div className={styles.destStationName}>
                              {trip.toStation}
                            </div>
                          </div>
                        </div>

                        {/* Cột phải: Loại xe, số ghế trống, giá vé */}
                        <div className={styles.priceBlock}>
                          <div className={styles.busMetaRow}>
                            <span className={styles.busTypeLabel}>
                              • {trip.busLabel}
                            </span>
                            <span className={styles.seatCountLabel}>
                              • {trip.availableSeats} chỗ trống
                            </span>
                          </div>
                          <div className={styles.tripPriceText}>
                            {trip.price.toLocaleString("vi-VN")}đ
                          </div>
                        </div>
                      </div>

                      {/* Phần đáy thẻ: 4 tab thông tin + nút Chọn chuyến */}
                      <div className={styles.cardBottomBar}>
                        <div className={styles.cardTabs}>
                          <button
                            type="button"
                            onClick={() =>
                              toggleCardDetailTab(trip.id, "seats")
                            }
                            className={`${styles.cardTabBtn} ${
                              isExpanded && expandedCardTab?.tab === "seats"
                                ? styles.cardTabBtnActive
                                : ""
                            }`}
                          >
                            Chọn ghế
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleCardDetailTab(trip.id, "schedule")
                            }
                            className={`${styles.cardTabBtn} ${
                              isExpanded && expandedCardTab?.tab === "schedule"
                                ? styles.cardTabBtnActive
                                : ""
                            }`}
                          >
                            Lịch trình
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleCardDetailTab(trip.id, "transfer")
                            }
                            className={`${styles.cardTabBtn} ${
                              isExpanded && expandedCardTab?.tab === "transfer"
                                ? styles.cardTabBtnActive
                                : ""
                            }`}
                          >
                            Trung chuyển
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleCardDetailTab(trip.id, "policy")
                            }
                            className={`${styles.cardTabBtn} ${
                              isExpanded && expandedCardTab?.tab === "policy"
                                ? styles.cardTabBtnActive
                                : ""
                            }`}
                          >
                            Chính sách
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const params = new URLSearchParams({
                              tripId: trip.id,
                              from: trip.from,
                              to: trip.to,
                              fromStation: trip.fromStation,
                              toStation: trip.toStation,
                              departTime: trip.departTime,
                              arriveTime: trip.arriveTime,
                              date: trip.date,
                              busLabel: trip.busLabel,
                              price: String(trip.price),
                            });
                            router.push(`/dat-ve?${params.toString()}`);
                          }}
                          className={styles.chooseTripBtn}
                        >
                          Chọn chuyến
                        </button>
                      </div>

                      {/* Khung mở rộng khi bấm vào 1 trong 4 tab bên dưới */}
                      {isExpanded && (
                        <div className={styles.tabDrawer}>
                          {expandedCardTab?.tab === "seats" && (
                            <p>
                              <strong>Tình trạng chỗ trống:</strong> Còn{" "}
                              {trip.availableSeats} vị trí ({trip.decks.join(", ")} –{" "}
                              {trip.rowPositions.join(", ")}). Bấm{" "}
                              <strong>Chọn chuyến</strong> để tiến hành chọn vị
                              trí ghế trên sơ đồ xe.
                            </p>
                          )}
                          {expandedCardTab?.tab === "schedule" && (
                            <p>
                              <strong>Lộ trình dự kiến:</strong> Xuất bến{" "}
                              {trip.fromStation} lúc {trip.departTime} → Trạm
                              dừng nghỉ giữa tuyến → Trả khách tại{" "}
                              {trip.toStation} lúc {trip.arriveTime} (Tổng{" "}
                              {trip.durationShort} – {trip.distance}).
                            </p>
                          )}
                          {expandedCardTab?.tab === "transfer" && (
                            <p>
                              <strong>Dịch vụ trung chuyển:</strong> Funtrip hỗ
                              trợ xe trung chuyển đón/trả miễn phí trong bán
                              kính 7km từ {trip.fromStation} và {trip.toStation}.
                            </p>
                          )}
                          {expandedCardTab?.tab === "policy" && (
                            <p>
                              <strong>Lưu ý &amp; Chính sách vé:</strong>{" "}
                              {trip.note} Hỗ trợ đổi/hủy vé miễn phí trước giờ
                              khởi hành tối thiểu {REFUND_NOTICE_HOURS} tiếng.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* 4. PHẦN KHUYẾN MÃI NỔI BẬT */}
        <section id="khuyen-mai" className={styles.promoSection}>
          <h2 className={styles.sectionTitle}>KHUYẾN MÃI NỔI BẬT</h2>

          <div className={styles.promoGrid}>
            {PROMOTION_PAGES[promoPage % PROMOTION_PAGES.length].map((promo) => (
              <div key={promo.id} className={styles.promoCard}>
                <Image width={1672} height={941} sizes="(max-width: 700px) 100vw, 33vw"
                  src={promo.image} fetchPriority="low"
                  alt={promo.title}
                  className={styles.promoCardImg}
                />
              </div>
            ))}
          </div>

          <div className={styles.carouselDots}>
            {PROMOTION_PAGES.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Trang khuyến mãi ${idx + 1}`}
                onClick={() => setPromoPage(idx)}
                className={`${styles.dot} ${
                  promoPage === idx ? styles.dotActive : ""
                }`}
              />
            ))}
          </div>
        </section>
      </main>

      {/* 5. PHẦN TUYẾN PHỔ BIẾN */}
      <section id="tuyen-pho-bien" className={styles.popularWrapper}>
        <div className={styles.popularInner}>
          <div className={styles.popularHeader}>
            <h2 className={styles.sectionTitle}>TUYẾN PHỔ BIẾN</h2>
            <p className={styles.sectionSubtitle}>Điểm đến được yêu thích</p>
          </div>

          <div className={styles.popularGrid}>
            {POPULAR_ROUTES.map((group) => (
              <div key={group.origin} className={styles.cityCard}>
                <div className={styles.cityCover}>
                  <Image width={1200} height={600} sizes="(max-width: 700px) 100vw, 33vw"
                    src={group.image} fetchPriority="low"
                    alt={`Tuyến xe từ ${group.origin}`}
                    className={styles.cityCoverImg}
                  />
                  <div className={styles.cityCoverOverlay}>
                    <span className={styles.cityOriginLabel}>Tuyến xe từ</span>
                    <h3 className={styles.cityOriginName}>{group.origin}</h3>
                  </div>
                </div>

                <div className={styles.routeList}>
                  {group.destinations.map((dest) => (
                    <button
                      key={dest.to}
                      type="button"
                      onClick={() =>
                        handleSelectPopularRoute(group.origin, dest.to)
                      }
                      className={styles.routeRow}
                    >
                      <div className={styles.routeLeft}>
                        <span className={styles.routeDestName}>{dest.to}</span>
                        <span className={styles.routeMeta}>{dest.info}</span>
                      </div>
                      <span className={styles.routePrice}>{dest.price}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.journeySection} aria-labelledby="journey-title">
        <div className={styles.journeyHeading}><span className={styles.journeyEyebrow}>ĐI LÀ VUI, VỀ LÀ NHỚ!</span><h2 id="journey-title" className={styles.sectionTitle}>MỖI CHUYẾN ĐI, MỘT NIỀM VUI</h2><p className={styles.sectionSubtitle}>Cùng Funtrip khám phá những điểm đến thân thương.</p></div>
        <div className={styles.journeyGrid}>{JOURNEY_PHOTOS.map(photo=><figure key={photo.name} className={styles.journeyCard}><Image fetchPriority="low" src={photo.image} alt={photo.name} width={600} height={800} sizes="(max-width: 600px) 50vw, 25vw"/><figcaption><span>{photo.caption}</span><h3>{photo.name}</h3></figcaption></figure>)}</div>
      </section>
    </div>
  );
}
