"use client";
import {CustomerTopbar, CustomerNav} from "../../_components/CustomerHeader";

import React, { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { normalizeRouteSearch as normalizeText } from '@/lib/route-search';
import { useCatalogue } from '../useCatalogue';
import styles from "./lichTrinh.module.css";

interface ScheduleRoute {
  id: string;
  from: string;
  to: string;
  busType: string;
  distance: string;
  duration: string;
  price: number;
}

interface RouteGroup {
  groupId: string;
  originTitle: string;
  routes: ScheduleRoute[];
}

// Keep schedule filters in sync with searches from the home header.
export default function SchedulePage() {
  const params = useSearchParams(), from = params.get('from') ?? '', to = params.get('to') ?? '';
  return <ScheduleContent key={JSON.stringify([from,to])} initialFrom={from} initialTo={to} />;
}

function ScheduleContent({initialFrom,initialTo}:{initialFrom:string;initialTo:string}) {
  const router = useRouter();
  const { data, error } = useCatalogue();
  const SCHEDULE_GROUPS: RouteGroup[] = Array.from(new Set(data.routes.map(r=>r.from))).map(origin=>({groupId:origin,originTitle:`Tuyến từ ${origin}`,routes:data.routes.filter(r=>r.from===origin).map(r=>{const t=data.trips.find(t=>t.route===r.id);const v=data.vehicles.find(v=>v.id===t?.vehicle);return{id:r.id,from:r.from,to:r.to,busType:v?.type??'Xem chuyến',distance:`${r.distance} km`,duration:`${Number(r.duration)/60} giờ`,price:t?Number(t.base)+Number(t.fee):0};})}));
  const [fromInput, setFromInput] = useState(initialFrom);
  const [toInput, setToInput] = useState(initialTo);

  const handleSwap = () => {
    setFromInput(toInput);
    setToInput(fromInput);
  };

  // Lọc danh sách tuyến theo điểm đi và điểm đến
  const filteredGroups = (() => {
    const normFrom = normalizeText(fromInput);
    const normTo = normalizeText(toInput);

    return SCHEDULE_GROUPS.map((group) => {
      const matchedRoutes = group.routes.filter((route) => {
        const matchFrom =
          !normFrom || normalizeText(route.from).includes(normFrom);
        const matchTo = !normTo || normalizeText(route.to).includes(normTo);
        return matchFrom && matchTo;
      });

      return {
        ...group,
        routes: matchedRoutes,
      };
    }).filter((group) => group.routes.length > 0);
  })();

  const handleSelectRoute = (from: string, to: string) => {
    router.push(`/?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  };

  return (
    <div className={styles.pageWrapper}>
      {error && <p className="ft-public-alert" role="alert">{error}</p>}
      {/* 1. HEADER XANH NAVY ĐỒNG BỘ HỆ THỐNG */}
      <header className={styles.heroHeader}>
        <CustomerTopbar />

        {/* Thanh menu với tab LỊCH TRÌNH được gạch chân active */}
        <CustomerNav active="schedule" />
      </header>

      {/* 2. KHU VỰC TÌM KIẾM & BẢNG LỊCH TRÌNH */}
      <main className={styles.mainContainer}>
        {/* Thanh nhập điểm đi - điểm đến dạng viên thuốc kèm nút đảo chiều */}
        <div className={styles.searchBarWrapper}>
          <div className={styles.searchInputBox}>
            <svg
              className={styles.searchIcon}
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Nhập điểm đi (VD: Đà Lạt, Hà Nội...)"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
              className={styles.searchInput}
            />
            {fromInput && (
              <button
                type="button"
                onClick={() => setFromInput("")}
                className={styles.clearBtn}
                title="Xóa"
              >
                ×
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSwap}
            title="Đảo điểm đi và điểm đến"
            className={styles.swapButton}
          >
            ⇄
          </button>

          <div className={styles.searchInputBox}>
            <svg
              className={styles.searchIcon}
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Nhập điểm đến (VD: TP. Hồ Chí Minh, Sa Pa...)"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              className={styles.searchInput}
            />
            {toInput && (
              <button
                type="button"
                onClick={() => setToInput("")}
                className={styles.clearBtn}
                title="Xóa"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Thanh tiêu đề các cột */}
        <div className={styles.tableHeaderCard}>
          <div className={styles.colRoute}>Tuyến xe</div>
          <div className={styles.colType}>Loại xe</div>
          <div className={styles.colDistance}>Quãng đường</div>
          <div className={styles.colDuration}>Thời gian hành trình</div>
          <div className={styles.colAction}>Giá vé / Đặt vé</div>
        </div>

        {/* Danh sách các nhóm tuyến xe */}
        {filteredGroups.length === 0 ? (
          <div className={styles.emptyCard}>
            <p>
              Không tìm thấy tuyến xe phù hợp với từ khóa{" "}
              <strong>
                &ldquo;{fromInput || "Tất cả"} → {toInput || "Tất cả"}&rdquo;
              </strong>
              .
            </p>
            <button
              type="button"
              onClick={() => {
                setFromInput("");
                setToInput("");
              }}
              className={styles.resetFilterBtn}
            >
              Hiển thị tất cả tuyến xe
            </button>
          </div>
        ) : (
          <div className={styles.groupsList}>
            {filteredGroups.map((group) => (
              <div key={group.groupId} className={styles.routeGroupCard}>
                {group.routes.map((route) => (
                  <div key={route.id} className={styles.routeRow}>
                    <div className={styles.routeNameCell}>
                      <span className={styles.fromText}>{route.from}</span>
                      <span className={styles.dashText}> - </span>
                      <span className={styles.toText}>{route.to}</span>
                    </div>

                    <div className={styles.cellText}>{route.busType}</div>
                    <div className={styles.cellText}>{route.distance}</div>
                    <div className={styles.cellText}>{route.duration}</div>

                    <div className={styles.actionCell}>
                      <span className={styles.priceBadge}>
                        {route.price.toLocaleString("vi-VN")}đ
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectRoute(route.from, route.to)}
                        className={styles.findTripBtn}
                      >
                        Tìm tuyến
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
