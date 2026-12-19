"use client";
import { CHANGE_LOCK_HOURS } from '@/lib/ticket-change-policy';
import {CustomerTopbar, CustomerNav} from "../_components/CustomerHeader";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { matchesRouteSearch, normalizeRouteSearch } from '@/lib/route-search';
import { journeyArrival, journeyTime, vietnamDateAt, sameRoundTripSeatType } from '@/lib/round-trip';
import { useCatalogue, today, type Catalogue } from './useCatalogue';
import type { Row } from '../admin/_lib/operations';
import AvailableDatePicker from '../_components/AvailableDatePicker';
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

type BusCategory = "Ghế" | "Giường" | "Limousine";

// Một chuyến xe đã gộp sẵn thông tin tuyến và xe để hiển thị trên trang chủ.
interface BusTrip {
  id: string;
  departAt: string;
  arriveAt: number;
  date: string;
  from: string;
  to: string;
  fromStation: string;
  toStation: string;
  departTime: string;
  arriveTime: string;
  durationShort: string;
  distance: string;
  busCategory: BusCategory;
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

const BUS_TYPES: BusCategory[] = [
  "Ghế",
  "Giường",
  "Limousine",
];
const ROW_POSITIONS = ["Hàng đầu", "Hàng giữa", "Hàng cuối"];
const DECK_OPTIONS = ["Tầng trên", "Tầng dưới"];

// Thứ trong tuần của ngày 'YYYY-MM-DD', ví dụ 'Thứ 2'.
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

// Bật/tắt một giá trị trong danh sách: có rồi thì bỏ ra, chưa có thì thêm vào cuối.
function toggleArrayItem(list: string[], item: string): string[] {
  if (list.includes(item)) {
    return list.filter((x) => x !== item);
  }
  return [...list, item];
}

// Lần tìm kiếm gần đây.
interface RecentSearch {
  from: string;
  to: string;
  date: string;      // 'YYYY-MM-DD'
  labelDate: string; // 'DD/MM/YYYY'
}

// Một điểm đến trong nhóm tuyến phổ biến.
interface PopularDestination {
  to: string;
  info: string;  // 'quãng đường - thời gian'
  price: string; // giá đã định dạng, hoặc 'Xem lịch trình'
}

// Nhóm tuyến phổ biến theo điểm đi.
interface PopularRoute {
  origin: string;
  image: string;
  destinations: PopularDestination[];
}

// Thẻ "Đặt nhanh theo điểm đến".
interface JourneyCard {
  name: string;
  image: string;
  caption: string;
  reachable: boolean;
  tripCount: number;        // số chuyến sắp chạy
  minPrice: number | null;  // giá thấp nhất (null = chưa có giá)
}

// Thẻ chuyến đang mở phần "Lưu ý".
interface ExpandedCardTab {
  tripId: string;
  tab: "policy";
}

// Nhóm loại xe dùng cho bộ lọc.
function busCategoryOf(type: string | undefined): BusCategory {
  if (type === 'Giường nằm') return 'Giường';
  if (type === 'Ghế ngồi') return 'Ghế';
  return 'Limousine';
}

// Gộp chuyến với tuyến và xe của nó thành dữ liệu hiển thị.
function toBusTrip(t: Row & { base: number; fee: number }, data: Catalogue): BusTrip {
  const r = data.routes.find(r => r.id === t.route);
  const v = data.vehicles.find(v => v.id === t.vehicle);
  const minutes = Number(r?.duration ?? 0); // thời gian dự kiến (phút)
  // Số ghế đã có người đặt trên chuyến.
  let occupiedCount = 0;
  for (const o of data.occupied) {
    if (o.trip === t.id) {
      occupiedCount += 1;
    }
  }
  let decks = ['Tầng dưới'];
  if (Number(v?.floors) > 1) {
    decks = ['Tầng trên','Tầng dưới'];
  }
  return { id: t.id, departAt:t.depart,arriveAt:journeyArrival(t.depart,t.arrive,minutes),date: t.depart.slice(0,10), from: r?.from ?? '', to: r?.to ?? '',
    fromStation: r?.from ?? '', toStation: r?.to ?? '', departTime: t.depart.slice(11,16), arriveTime: t.arrive.slice(11,16),
    durationShort: `${Math.floor(minutes/60)} giờ ${minutes%60 ? `${minutes%60} phút` : ''}`, distance: `${r?.distance ?? ''} km`,
    busCategory: busCategoryOf(v?.type), busLabel: v?.type ?? '',
    rowPositions: ['Hàng đầu','Hàng giữa','Hàng cuối'], decks,
    price: Number(t.base) + Number(t.fee), availableSeats: Math.max(0,Number(v?.capacity ?? 0) - occupiedCount),
    note: 'Vui lòng có mặt trước giờ khởi hành 15 phút.' };
}

// Ảnh bìa của nhóm tuyến theo điểm đi.
function popularRouteImage(origin: string) {
  if (origin.includes('Miền Đông')) return '/images/funtrip/tp-hcm.jpg';
  if (origin.includes('Miền Tây')) return '/images/funtrip/tp-hcm-2.jpg';
  if (origin.includes('Đà Nẵng')) return daNangImage.src;
  return '/images/funtrip/ha-noi-city.jpg';
}

// "back" có phải chuyến về hợp lệ của "out" không: ngược chiều, khởi hành sau khi lượt đi đến nơi, cùng loại ghế.
function isReturnOf(out: BusTrip, back: BusTrip) {
  return back.from===out.to&&back.to===out.from&&journeyTime(back.departAt)>out.arriveAt&&sameRoundTripSeatType({type:out.busLabel},{type:back.busLabel});
}

// Các ngày có chuyến (bỏ trùng, giữ thứ tự xuất hiện).
function uniqueDates(trips: BusTrip[]) {
  const dates: string[] = [];
  for (const t of trips) {
    if (!dates.includes(t.date)) {
      dates.push(t.date);
    }
  }
  return dates;
}

// Đọc điểm đi/điểm đến trên URL; đổi key để trang tìm lại khi URL đổi.
export default function HomePage() {
  const params = useSearchParams();
  const from = params.get('from')?.trim() ?? '';
  const to = params.get('to')?.trim() ?? '';
  return <HomeContent key={JSON.stringify([from, to])} initialFrom={from} initialTo={to} />;
}

interface HomeContentProps {
  initialFrom: string;
  initialTo: string;
}

// Trang chủ: tìm chuyến (một chiều/khứ hồi), kết quả + bộ lọc, khuyến mãi, tuyến phổ biến.
function HomeContent({ initialFrom, initialTo }: HomeContentProps) {
  const router = useRouter();
  const { data, error: catalogueError, loading } = useCatalogue();

  // Tất cả bến xe (bỏ trùng, sắp xếp).
  const STATIONS: string[] = [];
  for (const r of data.routes) {
    for (const station of [r.from, r.to]) {
      if (!STATIONS.includes(station)) {
        STATIONS.push(station);
      }
    }
  }
  STATIONS.sort();

  const liveTrips: BusTrip[] = [];
  for (const t of data.trips) {
    liveTrips.push(toBusTrip(t, data));
  }

  // Tuyến phổ biến: 3 điểm đi đầu tiên, mỗi điểm tối đa 3 điểm đến (kèm giá của chuyến đầu tiên tìm thấy).
  const origins: string[] = [];
  for (const r of data.routes) {
    if (!origins.includes(r.from)) {
      origins.push(r.from);
    }
  }
  const POPULAR_ROUTES: PopularRoute[] = [];
  for (const origin of origins.slice(0,3)) {
    const destinations: PopularDestination[] = [];
    for (const r of data.routes.filter(r => r.from === origin).slice(0,3)) {
      const t = liveTrips.find(t => t.from === r.from && t.to === r.to);
      destinations.push({to:r.to,info:`${r.distance} km - ${Number(r.duration)/60} giờ`,price:t ? `${t.price.toLocaleString('vi-VN')}đ` : 'Xem lịch trình'});
    }
    POPULAR_ROUTES.push({ origin, image: popularRouteImage(origin), destinations });
  }

  // Destination shortcuts: only show places a route actually reaches, with live trip data.
  const JOURNEY_CARDS: JourneyCard[] = [];
  for (const photo of JOURNEY_PHOTOS) {
    const reachable = data.routes.some(r => matchesRouteSearch(r.to, photo.name));
    if (!reachable) continue;
    // Các chuyến sắp chạy tới điểm này, và giá thấp nhất (bỏ giá 0).
    const upcoming = liveTrips.filter(t => matchesRouteSearch(t.to, photo.name) && t.date >= today());
    const prices = upcoming.map(t => t.price).filter(p => p > 0);
    let minPrice: number | null = null;
    if (prices.length) {
      minPrice = Math.min(...prices);
    }
    JOURNEY_CARDS.push({ ...photo, reachable, tripCount: upcoming.length, minPrice });
  }

  const [tripType, setTripType] = useState<"oneway" | "roundtrip">("oneway");
  const [fromStation, setFromStation] = useState(initialFrom);
  const [toStation, setToStation] = useState(initialTo);
  // Every station connects to every other station in both directions; a station is never offered as its own destination.
  const ORIGINS=STATIONS.filter(station=>station!==toStation);
  const DESTINATIONS=STATIONS.filter(station=>station!==fromStation);
  const sameStation=Boolean(fromStation)&&normalizeRouteSearch(fromStation)===normalizeRouteSearch(toStation);
  const [chosenDepartDate, setDepartDate] = useState(today);
  const [returnDate, setReturnDate] = useState(today);
  const [requestedTicketCount,setTicketCount]=useState(1);
  const [outboundId,setOutboundId]=useState(''); // khứ hồi: chuyến đi đã chọn (đang chọn chuyến về)
  const minimumDate = today();
  let outbound: BusTrip | undefined = undefined;
  if (tripType==='roundtrip') {
    outbound = liveTrips.find(t=>t.id===outboundId);
  }

  // Chuyến đúng tuyến đang tìm.
  function onSearchedRoute(t: BusTrip) {
    return matchesRouteSearch(t.from,fromStation)&&matchesRouteSearch(t.to,toStation);
  }

  // A chosen date with no open trip (default today, a date that sold out, or yesterday after midnight)
  // falls forward to the nearest date that still has a trip on this route.
  const openRouteTrips=liveTrips.filter(t=>onSearchedRoute(t)&&t.availableSeats>0&&t.date>=minimumDate);
  const openDepartDates=uniqueDates(openRouteTrips).sort();
  let departDate=chosenDepartDate;
  if (!openDepartDates.includes(chosenDepartDate)) {
    departDate=openDepartDates.find(d=>d>=chosenDepartDate)??openDepartDates[0]??chosenDepartDate;
  }

  // Ngày về sớm nhất: ngày lượt đi đến nơi (hoặc ngày đi).
  let earliestReturn=departDate;
  if (outbound) {
    earliestReturn=vietnamDateAt(outbound.arriveAt);
  }
  let requestedReturnDate=returnDate;
  if (returnDate<earliestReturn) {
    requestedReturnDate=earliestReturn;
  }
  // Ngày về: nếu ngày đã chọn không có chuyến về phù hợp thì lấy ngày gần nhất có chuyến.
  let returnOutbounds: BusTrip[];
  if (outbound) {
    returnOutbounds=[outbound];
  } else {
    returnOutbounds=openRouteTrips.filter(t=>t.date===departDate);
  }
  const openReturnTrips=liveTrips.filter(t=>t.availableSeats>0&&t.date>=requestedReturnDate&&returnOutbounds.some(out=>isReturnOf(out,t)));
  const openReturnDates=uniqueDates(openReturnTrips).sort();
  let effectiveReturnDate=requestedReturnDate;
  if (openReturnDates[0]&&!openReturnDates.includes(requestedReturnDate)) {
    effectiveReturnDate=openReturnDates[0];
  }

  // Các chuyến hiển thị trong ngày: khứ hồi đã chọn lượt đi thì là các chuyến về, ngược lại là chuyến đi.
  function isShownTrip(t: BusTrip, routeFrom: string, routeTo: string) {
    if (outbound) {
      return isReturnOf(outbound,t)&&t.date===effectiveReturnDate;
    }
    return matchesRouteSearch(t.from,routeFrom)&&matchesRouteSearch(t.to,routeTo)&&t.date===departDate;
  }

  // Số vé tối đa có thể chọn = số ghế trống nhiều nhất trong các chuyến (khứ hồi: tính cả lượt đi).
  const quantityTrips=liveTrips.filter(t=>isShownTrip(t,fromStation,toStation));
  let availableQuantity=0;
  for (const t of quantityTrips) {
    let seats=t.availableSeats;
    if (outbound) {
      seats=Math.min(outbound.availableSeats,t.availableSeats);
    }
    availableQuantity=Math.max(availableQuantity,seats);
  }
  const ticketCount=Math.min(requestedTicketCount,Math.max(1,availableQuantity));

  // Các ngày đi/ngày về chọn được (còn đủ ghế cho số vé).
  const departureChoices=liveTrips.filter(t=>onSearchedRoute(t)&&t.availableSeats>=ticketCount&&t.date>=minimumDate);
  const availableDepartDates=uniqueDates(departureChoices);
  let outboundChoices: BusTrip[];
  if (outbound) {
    outboundChoices=[outbound];
  } else {
    outboundChoices=departureChoices.filter(t=>t.date===departDate);
  }
  const returnChoices=liveTrips.filter(t=>t.date>=minimumDate&&t.availableSeats>=ticketCount&&outboundChoices.some(out=>isReturnOf(out,t)));
  const availableReturnDates=uniqueDates(returnChoices);
  const [searchError,setSearchError]=useState('');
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
  const [expandedCardTab, setExpandedCardTab] = useState<ExpandedCardTab | null>(null);

  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([]);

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

  // Đổi chiều điểm đi/điểm đến.
  function handleSwap() {
    setFromStation(toStation);
    setToStation(fromStation);
    setOutboundId('');
    setSearchError('');
  }

  // Cuộn tới khu vực kết quả (đợi một chút để khu vực kịp hiện ra).
  function scrollToResults() {
    setTimeout(() => {
      const el = document.getElementById("ket-qua");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  }

  // Bấm "Tìm chuyến xe": kiểm tra lựa chọn, hiện kết quả và lưu vào "Tìm kiếm gần đây".
  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (sameStation) {
      setSearchError('Điểm đi và điểm đến phải khác nhau.');
      return;
    }
    if (!availableDepartDates.includes(departDate)) {
      setSearchError('Vui lòng chọn ngày đi có chuyến đang mở và còn đủ ghế.');
      return;
    }
    if(tripType==='roundtrip'&&!availableReturnDates.includes(effectiveReturnDate)){
      setSearchError('Vui lòng chọn ngày về có chuyến phù hợp sau khi lượt đi đến nơi.');
      return;
    }
    setSearchError('');
    setSearchedRoute({ from: fromStation, to: toStation });
    setShowResults(true);
    setExpandedCardTab(null);

    const [y, m, d] = departDate.split("-");
    const formattedLabel = `${d}/${m}/${y}`;

    // Thêm vào đầu danh sách (bỏ qua nếu đã có), giữ tối đa 3 mục.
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
  }

  // Bấm một tuyến phổ biến: điền điểm đi/đến và hiện kết quả.
  function handleSelectPopularRoute(from: string, to: string) {
    setOutboundId('');
    setSearchError('');
    setFromStation(from);
    setToStation(to);
    setSearchedRoute({ from, to });
    setShowResults(true);
    setExpandedCardTab(null);
    scrollToResults();
  }

  // Bấm một mục "Tìm kiếm gần đây".
  function handleSelectRecentSearch(item: RecentSearch) {
    setFromStation(item.from);
    setToStation(item.to);
    setDepartDate(item.date);
    setOutboundId('');
    setSearchError('');
    setSearchedRoute({ from: item.from, to: item.to });
    setShowResults(true);
    scrollToResults();
  }

  function handleClearFilters() {
    setSelectedTimeSlots([]);
    setSelectedBusTypes([]);
    setSelectedRows([]);
    setSelectedDecks([]);
  }

  // Đổi một chiều/khứ hồi thì chọn lại chuyến đi.
  function changeTripType(type: "oneway" | "roundtrip") {
    setTripType(type);
    setOutboundId('');
  }

  function changeFromStation(value: string) {
    setFromStation(value);
    setOutboundId('');
    setSearchError('');
  }

  function changeToStation(value: string) {
    setToStation(value);
    setOutboundId('');
    setSearchError('');
  }

  function changeDepartDate(value: string) {
    setDepartDate(value);
    setOutboundId('');
    setSearchError('');
  }

  function changeReturnDate(value: string) {
    setReturnDate(value);
    setSearchError('');
  }

  function changeTicketCount(value: string) {
    setTicketCount(Number(value));
    setOutboundId('');
  }

  // Bấm "Chọn chuyến": khứ hồi chưa chọn lượt đi thì ghi nhớ lượt đi và chuyển sang chọn chuyến về;
  // ngược lại sang trang đặt vé.
  function handleChooseTrip(trip: BusTrip) {
    if(tripType==='roundtrip'&&!outbound){
      setOutboundId(trip.id);
      // Ngày về không được trước ngày lượt đi đến nơi.
      const arrivalDate=vietnamDateAt(trip.arriveAt);
      setReturnDate(returnDate<arrivalDate?arrivalDate:returnDate);
      handleClearFilters();
      setExpandedCardTab(null);
      scrollToResults();
      return;
    }
    const params = new URLSearchParams({
      tripId: outbound?.id??trip.id,
      count: String(ticketCount),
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
    if(outbound)params.set('returnTripId',trip.id);
    router.push(`/dat-ve?${params.toString()}`);
  }

  const hasActiveFilters =
    selectedTimeSlots.length > 0 ||
    selectedBusTypes.length > 0 ||
    selectedRows.length > 0 ||
    selectedDecks.length > 0;

  // Chuyến có qua được bộ lọc bên trái không.
  function passesFilters(trip: BusTrip) {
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
  }

  // Lọc và sắp xếp danh sách chuyến xe (theo tuyến đã bấm tìm, đủ ghế, qua bộ lọc).
  const filteredAndSortedTrips: BusTrip[] = [];
  for (const t of liveTrips) {
    if (isShownTrip(t,searchedRoute.from,searchedRoute.to) && t.availableSeats>=ticketCount && passesFilters(t)) {
      filteredAndSortedTrips.push(t);
    }
  }
  filteredAndSortedTrips.sort((a, b) => {
    if (sortBy === "price") return a.price - b.price;
    if (sortBy === "seats") return b.availableSeats - a.availableSeats;
    return a.departTime.localeCompare(b.departTime);
  });

  // "Tìm kiếm gần đây" chỉ hiện các mục còn chuyến đủ ghế.
  const visibleRecentSearches = recentSearches.filter(item => item.date >= minimumDate&&liveTrips.some(trip=>trip.date===item.date&&matchesRouteSearch(trip.from,item.from)&&matchesRouteSearch(trip.to,item.to)&&trip.availableSeats>=ticketCount));

  // Các lựa chọn số vé: 1..số vé tối đa.
  const ticketCountOptions: number[] = [];
  for (let count = 1; count <= availableQuantity; count++) {
    ticketCountOptions.push(count);
  }

  // Ngày về nhỏ nhất được chọn.
  let minReturnDate=minimumDate;
  if (earliestReturn>minimumDate) {
    minReturnDate=earliestReturn;
  }

  // Bấm lại "Lưu ý" của thẻ đang mở thì đóng, bấm thẻ khác thì mở thẻ đó.
  function toggleCardDetailTab(tripId: string, tab: "policy") {
    setExpandedCardTab((prev) =>
      prev && prev.tripId === tripId && prev.tab === tab
        ? null
        : { tripId, tab }
    );
  }

  // Nhãn nút chọn chuyến.
  let chooseTripText = 'Chọn chuyến';
  if (tripType==='roundtrip') {
    chooseTripText = outbound ? 'Chọn chuyến về' : 'Chọn chuyến đi';
  }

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
            <Image width={bannerImage.width} height={bannerImage.height} sizes="(max-width: 972px) 100vw, 940px" loading="eager" fetchPriority="high"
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
                  onChange={() => changeTripType("oneway")}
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
                  onChange={() => changeTripType("roundtrip")}
                  className={styles.radioInput}
                />
                Khứ hồi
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
                  onChange={(e) => changeFromStation(e.target.value)}
                  className={styles.selectField}
                >
                  <option value="">Tất cả bến xe</option>
                  {fromStation && !ORIGINS.includes(fromStation) && <option value={fromStation}>{fromStation}</option>}
                  {ORIGINS.map((station) => (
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
                  onChange={(e) => changeToStation(e.target.value)}
                  className={styles.selectField}
                >
                  <option value="">Tất cả bến xe</option>
                  {toStation && !DESTINATIONS.includes(toStation) && <option value={toStation}>{toStation}</option>}
                  {DESTINATIONS.map((station) => (
                    <option key={station} value={station}>
                      {station}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.inputBox}>
              <span className={styles.inputLabel}>Ngày đi</span>
              <AvailableDatePicker label="Ngày đi" value={departDate} availableDates={availableDepartDates} minDate={minimumDate} disabled={loading} onChange={changeDepartDate}/>
              <span className={styles.dayOfWeekText}>
                {availableDepartDates.includes(departDate)?getVietnameseDayOfWeek(departDate):''}
              </span>
            </div>

            {tripType === "roundtrip" && (
              <div className={styles.inputBox}>
                <span className={styles.inputLabel}>Ngày về</span>
                <AvailableDatePicker label="Ngày về" value={effectiveReturnDate} availableDates={availableReturnDates} minDate={minReturnDate} disabled={loading} onChange={changeReturnDate}/>
                <span className={styles.dayOfWeekText}>
                  {availableReturnDates.includes(effectiveReturnDate)?getVietnameseDayOfWeek(effectiveReturnDate):''}
                </span>
              </div>
            )}

            <div className={styles.inputBox}>
              <label htmlFor="search-ticket-count" className={styles.inputLabel}>Số vé</label>
              <select id="search-ticket-count" value={availableQuantity?ticketCount:0} disabled={loading||availableQuantity===0} onChange={event=>changeTicketCount(event.target.value)} className={styles.selectField}>
                {availableQuantity===0&&<option value={0}>{loading?'Đang tải…':quantityTrips.length?'Không còn ghế trống':'Chưa có chuyến phù hợp'}</option>}
                {ticketCountOptions.map(count=><option key={count} value={count}>{count}</option>)}
              </select>
            </div>

          </div>

          {searchError&&<p role="alert" className={styles.searchError}>{searchError}</p>}
          <div className={styles.recentSection}>
            <div className={styles.recentTitle}>Tìm kiếm gần đây</div>
            <div className={styles.recentList}>
              {visibleRecentSearches.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectRecentSearch(item)}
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
                  {outbound?'Lượt về: ':tripType==='roundtrip'?'Lượt đi: ':''}{outbound?.to||searchedRoute.from || 'Tất cả điểm đi'} - {outbound?.from||searchedRoute.to || 'Tất cả điểm đến'} (
                  {filteredAndSortedTrips.length})
                </h2>
                {outbound&&<button type="button" className={styles.resetFilterAction} onClick={()=>{setOutboundId('');handleClearFilters();}}>Chọn lại chuyến đi</button>}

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
                    {outbound?'Chưa có chuyến về cùng loại ghế phù hợp. Vui lòng đổi ngày về hoặc điều kiện lọc.':'Không tìm thấy chuyến xe phù hợp với điều kiện lọc hiện tại.'}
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

                      {/* Chọn chuyến để đặt vé */}
                      <div className={styles.cardBottomBar}>
                        <button
                          type="button"
                          onClick={() => toggleCardDetailTab(trip.id, "policy")}
                          className={styles.noteTrigger}
                        >
                          Lưu ý: {trip.note}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChooseTrip(trip)}
                          className={styles.chooseTripBtn}
                        >
                          {chooseTripText}
                        </button>
                      </div>

                      {/* Chi tiết khi bấm lưu ý */}
                      {isExpanded && (
                        <div className={styles.tabDrawer}>
                          <p>
                            <strong>Lưu ý &amp; Chính sách vé:</strong>{" "}
                            {trip.note} Đổi/hủy vé trực tuyến trước giờ khởi hành
                            tối thiểu {CHANGE_LOCK_HOURS} tiếng được miễn phí. Hủy vé hoàn toàn bộ số tiền đã trả; đổi vé chỉ thu thêm hoặc hoàn phần chênh lệch.
                          </p>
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

      {!loading && JOURNEY_CARDS.length > 0 && (
        <section className={styles.journeySection} aria-labelledby="journey-title">
          <div className={styles.journeyHeading}>
            <h2 id="journey-title" className={styles.sectionTitle}>Đặt nhanh theo điểm đến</h2>
            <p className={styles.sectionSubtitle}>Giá thấp nhất trong các chuyến sắp chạy.</p>
          </div>
          <ul className={styles.journeyGrid}>
            {JOURNEY_CARDS.map(card => (
              <li key={card.name}>
                <Link href={`/lich-trinh?${new URLSearchParams({ to: card.name })}`} className={styles.journeyCard}>
                  <Image fetchPriority="low" src={card.image} alt="" width={600} height={450} sizes="(max-width: 700px) 50vw, 33vw" />
                  <div className={styles.journeyBody}>
                    <h3>{card.name}</h3>
                    <span className={styles.journeyMeta}>
                      {card.tripCount === 0
                        ? 'Chưa có chuyến sắp tới'
                        : `${card.minPrice !== null ? `Từ ${card.minPrice.toLocaleString('vi-VN')}đ · ` : ''}${card.tripCount} chuyến sắp tới`}
                    </span>
                    <span className={styles.journeyLink} aria-hidden="true">Xem lịch trình →</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
