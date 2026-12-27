/* ============================================================================
 * js/lunar.js — Vietnamese Lunar Calendar (UTC+7) — 100% Offline
 * Based on Hồ Ngọc Đức's astronomical algorithm (standard Vietnam timezone = 7)
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  const TIMEZONE = 7;
  const PI = Math.PI;
  const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
  const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];

  function INT(d) {
    return Math.floor(d);
  }

  function jdFromDate(dd, mm, yy) {
    const a = INT((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd =
      dd +
      INT((153 * m + 2) / 5) +
      365 * y +
      INT(y / 4) -
      INT(y / 100) +
      INT(y / 400) -
      32045;
    if (jd < 2299161) {
      jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    }
    return jd;
  }

  function jdToDate(jd) {
    let a, b, c;
    if (jd > 2299160) {
      a = jd + 32044;
      b = INT((4 * a + 3) / 146097);
      c = a - INT((b * 146097) / 4);
    } else {
      b = 0;
      c = jd + 32082;
    }
    const d = INT((4 * c + 3) / 1461);
    const e = c - INT((1461 * d) / 4);
    const m = INT((5 * e + 2) / 153);
    const day = e - INT((153 * m + 2) / 5) + 1;
    const month = m + 3 - 12 * INT(m / 10);
    const year = b * 100 + d - 4800 + INT(m / 10);
    return { day, month, year };
  }

  function getNewMoonDay(k, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const dr = PI / 180;
    let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 = Jd1 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    let deltat;
    if (T < -11) {
      deltat = 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3;
    } else {
      deltat = -0.000278 + 0.000265 * T + 0.000262 * T2;
    }
    const JdNew = Jd1 + C1 - deltat;
    return INT(JdNew + 0.5 + tz / 24);
  }

  function getSunLongitude(jdn, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const T = (jdn - 2451545.5 - tz / 24) / 36525;
    const T2 = T * T;
    const dr = PI / 180;
    const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
    let L = L0 + DL;
    L = L * dr;
    L = L - PI * 2 * INT(L / (PI * 2));
    return INT((L / PI) * 6);
  }

  function getLunarMonth11(yy, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = INT(off / 29.530588853);
    let nm = getNewMoonDay(k, tz);
    const sunLong = getSunLongitude(nm, tz);
    if (sunLong >= 9) {
      nm = getNewMoonDay(k - 1, tz);
    }
    return nm;
  }

  function getLeapMonthOffset(a11, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last = 0;
    let i = 1;
    let arc = getSunLongitude(getNewMoonDay(k + i, tz), tz);
    do {
      last = arc;
      i++;
      arc = getSunLongitude(getNewMoonDay(k + i, tz), tz);
    } while (arc !== last && i < 14);
    return i - 1;
  }

  function convertSolar2Lunar(dd, mm, yy, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const dayNumber = jdFromDate(dd, mm, yy);
    const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = getNewMoonDay(k + 1, tz);
    if (monthStart > dayNumber) {
      monthStart = getNewMoonDay(k, tz);
    }
    let a11 = getLunarMonth11(yy, tz);
    let b11 = a11;
    let lunarYear;
    if (a11 >= monthStart) {
      lunarYear = yy;
      a11 = getLunarMonth11(yy - 1, tz);
    } else {
      lunarYear = yy + 1;
      b11 = getLunarMonth11(yy + 1, tz);
    }
    const lunarDay = dayNumber - monthStart + 1;
    const diff = INT((monthStart - a11) / 29);
    let lunarLeap = 0;
    let lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      const leapMonthDiff = getLeapMonthOffset(a11, tz);
      if (diff >= leapMonthDiff) {
        lunarMonth = diff + 10;
        if (diff === leapMonthDiff) {
          lunarLeap = 1;
        }
      }
    }
    if (lunarMonth > 12) {
      lunarMonth = lunarMonth - 12;
    }
    if (lunarMonth >= 11 && diff < 4) {
      lunarYear -= 1;
    }
    return {
      day: lunarDay,
      month: lunarMonth,
      year: lunarYear,
      leap: lunarLeap,
      canChiYear: getCanChiYear(lunarYear)
    };
  }

  function convertLunar2Solar(lunarDay, lunarMonth, lunarYear, lunarLeap, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const leap = lunarLeap ? 1 : 0;
    let a11, b11;
    if (lunarMonth < 11) {
      a11 = getLunarMonth11(lunarYear - 1, tz);
      b11 = getLunarMonth11(lunarYear, tz);
    } else {
      a11 = getLunarMonth11(lunarYear, tz);
      b11 = getLunarMonth11(lunarYear + 1, tz);
    }
    const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    let off = lunarMonth - 11;
    if (off < 0) {
      off += 12;
    }
    if (b11 - a11 > 365) {
      const leapOff = getLeapMonthOffset(a11, tz);
      let leapMonth = leapOff - 2;
      if (leapMonth < 0) {
        leapMonth += 12;
      }
      if (leap !== 0 && lunarMonth !== leapMonth) {
        return { day: 0, month: 0, year: 0, valid: false };
      } else if (leap !== 0 || off >= leapOff) {
        off += 1;
      }
    } else if (leap !== 0) {
      return { day: 0, month: 0, year: 0, valid: false };
    }
    const monthStart = getNewMoonDay(k + off, tz);
    const nextMonthStart = getNewMoonDay(k + off + 1, tz);
    const monthLength = nextMonthStart - monthStart;
    let adjustedDay = lunarDay;
    let fellBack = false;
    if (lunarDay > monthLength) {
      adjustedDay = monthLength; // e.g., day 30 in a 29-day lunar month
      fellBack = true;
    }
    const res = jdToDate(monthStart + adjustedDay - 1);
    return {
      day: res.day,
      month: res.month,
      year: res.year,
      monthLength,
      adjustedDay,
      fellBack,
      valid: true
    };
  }

  function getCanChiYear(year) {
    if (!year || isNaN(year)) return '';
    const y = Number(year);
    const can = CAN[((y + 6) % 10 + 10) % 10];
    const chi = CHI[((y + 8) % 12 + 12) % 12];
    return can + ' ' + chi;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatSolar(d, m, y) {
    if (d && m && y) return pad2(d) + '/' + pad2(m) + '/' + y;
    if (m && y) return pad2(m) + '/' + y;
    if (y) return '' + y;
    return '';
  }

  function formatLunar(lunar) {
    if (!lunar || !lunar.day || !lunar.month) return '';
    const leapTxt = lunar.leap ? ' (nhuận)' : '';
    const cc = lunar.canChiYear || (lunar.year ? getCanChiYear(lunar.year) : '');
    return pad2(lunar.day) + '/' + pad2(lunar.month) + leapTxt + (cc ? ' ' + cc : '');
  }

  function parseSolarDate(str) {
    if (!str || typeof str !== 'string') return null;
    const s = str.trim();
    if (!s) return null;
    // DD/MM/YYYY or D/M/YYYY
    let m = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{3,4})$/);
    if (m) {
      const day = parseInt(m[1], 10);
      const month = parseInt(m[2], 10);
      const year = parseInt(m[3], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { day, month, year, precision: 'full' };
      }
    }
    // YYYY-MM-DD
    m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (m) {
      const year = parseInt(m[1], 10);
      const month = parseInt(m[2], 10);
      const day = parseInt(m[3], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return { day, month, year, precision: 'full' };
      }
    }
    // MM/YYYY
    m = s.match(/^(\d{1,2})[\/\-\.](\d{4})$/);
    if (m) {
      const month = parseInt(m[1], 10);
      const year = parseInt(m[2], 10);
      if (month >= 1 && month <= 12) {
        return { day: null, month, year, precision: 'month' };
      }
    }
    // YYYY
    m = s.match(/^(\d{4})$/);
    if (m) {
      return { day: null, month: null, year: parseInt(m[1], 10), precision: 'year' };
    }
    return null;
  }

  function parseLunarDate(str) {
    if (!str || typeof str !== 'string') return null;
    const s = str.trim();
    if (!s) return null;
    const isLeap = /nhuận|nhuan|\(n\)/i.test(s);
    const cleaned = s.replace(/\(?\s*(nhuận|nhuan|n)\s*\)?/gi, '').trim();
    // DD/MM [Can Chi | YYYY]
    const m = cleaned.match(/^(\d{1,2})[\/\-\.](\d{1,2})(?:[\/\-\.](\d{3,4}))?(?:\s+(.+))?$/);
    if (m) {
      const day = parseInt(m[1], 10);
      const month = parseInt(m[2], 10);
      const year = m[3] ? parseInt(m[3], 10) : null;
      const canChi = m[4] ? m[4].trim() : '';
      if (day >= 1 && day <= 30 && month >= 1 && month <= 12) {
        return { day, month, year, leap: isLeap ? 1 : 0, canChi, precision: year ? 'full' : 'dayMonth' };
      }
    }
    // Year only
    const yOnly = cleaned.match(/^(\d{4})$/);
    if (yOnly) {
      return { day: null, month: null, year: parseInt(yOnly[1], 10), leap: 0, canChi: getCanChiYear(yOnly[1]), precision: 'year' };
    }
    return null;
  }

  function stripTime(date) {
    const d = date ? new Date(date.getTime()) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function diffDays(dateA, dateB) {
    const a = Date.UTC(dateA.getFullYear(), dateA.getMonth(), dateA.getDate());
    const b = Date.UTC(dateB.getFullYear(), dateB.getMonth(), dateB.getDate());
    return Math.round((a - b) / 86400000);
  }

  /**
   * Pre-computes the next `count` solar occurrences of a recurring Lunar date (day, month).
   * Handles lunar year boundary cleanly (months 11-12 falling in Jan-Feb of next solar year).
   */
  function getNextLunarOccurrences(lunarDay, lunarMonth, count, fromDate) {
    const start = stripTime(fromDate);
    const results = [];
    const startYear = start.getFullYear() - 1;
    let ly = startYear;
    let guard = 0;
    while (results.length < count && guard < count + 10) {
      const solar = convertLunar2Solar(lunarDay, lunarMonth, ly, 0, TIMEZONE);
      if (solar && solar.valid) {
        const dt = new Date(solar.year, solar.month - 1, solar.day);
        if (diffDays(dt, start) >= 0) {
          results.push({
            solarDate: dt,
            solarDay: solar.day,
            solarMonth: solar.month,
            solarYear: solar.year,
            lunarDay: solar.adjustedDay,
            originalLunarDay: lunarDay,
            lunarMonth,
            lunarYear: ly,
            canChiYear: getCanChiYear(ly),
            fellBack: solar.fellBack
          });
        }
      }
      ly++;
      guard++;
    }
    return results;
  }

  /**
   * Pre-computes the next `count` solar occurrences of a recurring Solar birthday.
   * Handles Feb 29 gracefully (falls back to Feb 28 in non-leap years).
   */
  function getNextSolarOccurrences(day, month, count, fromDate) {
    const start = stripTime(fromDate);
    const results = [];
    let yr = start.getFullYear();
    while (results.length < count) {
      let d = day;
      let fellBack = false;
      const maxD = new Date(yr, month, 0).getDate();
      if (d > maxD) {
        d = maxD;
        fellBack = true;
      }
      const dt = new Date(yr, month - 1, d);
      if (diffDays(dt, start) >= 0) {
        results.push({
          solarDate: dt,
          solarDay: d,
          solarMonth: month,
          solarYear: yr,
          fellBack
        });
      }
      yr++;
    }
    return results;
  }

  function getUpcomingEvents(data, windowDays, fromDate) {
    const win = windowDays === undefined ? 60 : windowDays;
    const base = stripTime(fromDate);
    const events = [];
    const members = (data && data.members) || {};

    Object.keys(members).forEach((id) => {
      const m = members[id];
      if (!m) return;

      // Lunar Giỗ (death anniversary)
      if (m.isDeceased) {
        let lp = parseLunarDate(m.deathLunar);
        if ((!lp || !lp.day || !lp.month) && m.deathSolar) {
          const sp = parseSolarDate(m.deathSolar);
          if (sp && sp.day && sp.month && sp.year) {
            const conv = convertSolar2Lunar(sp.day, sp.month, sp.year, TIMEZONE);
            lp = { day: conv.day, month: conv.month, year: conv.year, leap: conv.leap };
          }
        }
        if (lp && lp.day && lp.month) {
          const occ = getNextLunarOccurrences(lp.day, lp.month, 1, base)[0];
          if (occ) {
            const daysUntil = diffDays(occ.solarDate, base);
            if (daysUntil >= 0 && daysUntil <= win) {
              events.push({
                type: 'gio',
                memberId: m.id,
                memberName: m.fullName,
                alias: m.alias || '',
                gender: m.gender,
                solarDate: occ.solarDate,
                solarStr: formatSolar(occ.solarDay, occ.solarMonth, occ.solarYear),
                lunarStr: pad2(occ.lunarDay) + '/' + pad2(occ.lunarMonth) + ' Âm lịch',
                originalLunarDay: occ.originalLunarDay,
                lunarDay: lp.day,
                lunarMonth: lp.month,
                lunarYear: occ.lunarYear,
                canChiYear: occ.canChiYear,
                fellBack: occ.fellBack,
                daysUntil
              });
            }
          }
        }
      } else {
        // Living member Solar Birthday
        const sp = parseSolarDate(m.birthSolar);
        if (sp && sp.day && sp.month) {
          const occ = getNextSolarOccurrences(sp.day, sp.month, 1, base)[0];
          if (occ) {
            const daysUntil = diffDays(occ.solarDate, base);
            if (daysUntil >= 0 && daysUntil <= win) {
              const age = sp.year ? occ.solarYear - sp.year : null;
              events.push({
                type: 'birthday',
                memberId: m.id,
                memberName: m.fullName,
                alias: m.alias || '',
                gender: m.gender,
                solarDate: occ.solarDate,
                solarStr: formatSolar(occ.solarDay, occ.solarMonth, occ.solarYear),
                lunarStr: m.birthLunar || '',
                birthDay: sp.day,
                birthMonth: sp.month,
                birthYear: sp.year || null,
                age,
                fellBack: occ.fellBack,
                daysUntil
              });
            }
          }
        }
      }
    });

    events.sort((a, b) => a.daysUntil - b.daysUntil || (a.type === 'gio' ? -1 : 1));
    return events;
  }

  function getAnnualCalendar(data, solarYear) {
    const yr = solarYear || new Date().getFullYear();
    const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, events: [] }));
    const members = (data && data.members) || {};

    Object.keys(members).forEach((id) => {
      const m = members[id];
      if (!m) return;

      if (m.isDeceased) {
        let lp = parseLunarDate(m.deathLunar);
        if ((!lp || !lp.day || !lp.month) && m.deathSolar) {
          const sp = parseSolarDate(m.deathSolar);
          if (sp && sp.day && sp.month && sp.year) {
            const conv = convertSolar2Lunar(sp.day, sp.month, sp.year, TIMEZONE);
            lp = { day: conv.day, month: conv.month, year: conv.year };
          }
        }
        if (lp && lp.day && lp.month) {
          // Check lunar years yr-1 and yr (since lunar 11-12 of yr-1 fall in solar yr)
          [yr - 1, yr].forEach((ly) => {
            const solar = convertLunar2Solar(lp.day, lp.month, ly, 0, TIMEZONE);
            if (solar && solar.valid && solar.year === yr) {
              months[solar.month - 1].events.push({
                type: 'gio',
                memberId: m.id,
                memberName: m.fullName,
                solarDay: solar.day,
                solarMonth: solar.month,
                solarYear: solar.year,
                solarStr: formatSolar(solar.day, solar.month, solar.year),
                lunarStr: pad2(solar.adjustedDay) + '/' + pad2(lp.month) + ' ÂL',
                lunarDay: lp.day,
                lunarMonth: lp.month,
                lunarYear: ly,
                fellBack: solar.fellBack
              });
            }
          });
        }
      } else {
        const sp = parseSolarDate(m.birthSolar);
        if (sp && sp.day && sp.month) {
          const maxD = new Date(yr, sp.month, 0).getDate();
          const d = Math.min(sp.day, maxD);
          months[sp.month - 1].events.push({
            type: 'birthday',
            memberId: m.id,
            memberName: m.fullName,
            solarDay: d,
            solarMonth: sp.month,
            solarYear: yr,
            solarStr: formatSolar(d, sp.month, yr),
            birthDay: sp.day,
            birthMonth: sp.month,
            birthYear: sp.year || null,
            age: sp.year ? yr - sp.year : null
          });
        }
      }
    });

    months.forEach((mo) => {
      mo.events.sort((a, b) => a.solarDay - b.solarDay || (a.type === 'gio' ? -1 : 1));
    });
    return months;
  }

  const ANIMAL_SHORT = ['Chuột', 'Trâu', 'Hổ', 'Mèo', 'Rồng', 'Rắn', 'Ngựa', 'Dê', 'Khỉ', 'Gà', 'Chó', 'Lợn'];
  const WEEKDAYS_VN = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  function getZodiacAnimal(lunarYear) {
    if (!lunarYear || isNaN(lunarYear)) return '';
    const idx = ((Number(lunarYear) + 8) % 12 + 12) % 12;
    return ANIMAL_SHORT[idx];
  }

  function getWeekdayVN(date) {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return '';
    return WEEKDAYS_VN[date.getDay()];
  }

  function getLeapMonthOfYear(lunarYear, timeZone) {
    const tz = timeZone === undefined ? TIMEZONE : timeZone;
    const yr = Number(lunarYear);
    if (!yr || isNaN(yr)) return 0;
    // Check lunar months 1..12: leap month occurs between a11 of yr-1 and b11 of yr (months 1..10),
    // or between a11 of yr and b11 of yr+1 (months 11..12).
    const a11Prev = getLunarMonth11(yr - 1, tz);
    const b11Cur = getLunarMonth11(yr, tz);
    if (b11Cur - a11Prev > 365) {
      const leapOff = getLeapMonthOffset(a11Prev, tz);
      let m = leapOff - 2;
      if (m < 0) m += 12;
      if (m >= 1 && m <= 10) return m;
    }
    const b11Next = getLunarMonth11(yr + 1, tz);
    if (b11Next - b11Cur > 365) {
      const leapOff = getLeapMonthOffset(b11Cur, tz);
      let m = leapOff - 2;
      if (m < 0) m += 12;
      if (m === 0) m = 12;
      if (m >= 11 && m <= 12) return m;
    }
    return 0;
  }

  function resolveMemberLunarYear(solarStr, lunarStr) {
    const sp = parseSolarDate(solarStr);
    if (sp && sp.day && sp.month && sp.year) {
      const conv = convertSolar2Lunar(sp.day, sp.month, sp.year, TIMEZONE);
      if (conv && conv.year) return conv.year;
    }
    const lp = parseLunarDate(lunarStr);
    if (lp && lp.year) return lp.year;
    if (sp && sp.year) return sp.year;
    return null;
  }

  function getBirthLunarInfo(member) {
    if (!member) return null;
    const ly = resolveMemberLunarYear(member.birthSolar, member.birthLunar);
    if (!ly) return null;
    const canChi = getCanChiYear(ly);
    const animal = getZodiacAnimal(ly);
    return {
      lunarYear: ly,
      canChi,
      animal,
      label: canChi + ' (' + animal + ')'
    };
  }

  function computeAgeInfo(member, refDate) {
    if (!member) return null;
    const birthSp = parseSolarDate(member.birthSolar);
    const birthLy = resolveMemberLunarYear(member.birthSolar, member.birthLunar);
    if (!birthLy && (!birthSp || !birthSp.year)) return null;

    if (member.isDeceased) {
      const deathSp = parseSolarDate(member.deathSolar);
      const deathLy = resolveMemberLunarYear(member.deathSolar, member.deathLunar);
      let tuoiMu = null;
      if (deathLy && birthLy && deathLy >= birthLy) {
        tuoiMu = deathLy - birthLy + 1;
      } else if (deathSp && deathSp.year && birthSp && birthSp.year && deathSp.year >= birthSp.year) {
        tuoiMu = deathSp.year - birthSp.year + 1;
      }
      if (tuoiMu === null || tuoiMu < 1 || tuoiMu > 150) return null;
      const prefix = tuoiMu >= 60 ? 'Hưởng thọ' : 'Hưởng dương';
      const shortPrefix = tuoiMu >= 60 ? 'Thọ' : 'Hưởng dương';
      return {
        isDeceased: true,
        age: tuoiMu,
        label: prefix + ' ' + tuoiMu + ' tuổi',
        short: shortPrefix + ' ' + tuoiMu + 't'
      };
    }

    const now = refDate || new Date();
    const curLunar = convertSolar2Lunar(now.getDate(), now.getMonth() + 1, now.getFullYear(), TIMEZONE);
    const lunarAge = birthLy && curLunar.year >= birthLy ? curLunar.year - birthLy + 1 : null;

    let solarAge = null;
    if (birthSp && birthSp.year) {
      solarAge = now.getFullYear() - birthSp.year;
      if (birthSp.month) {
        const beforeBday =
          now.getMonth() + 1 < birthSp.month ||
          (now.getMonth() + 1 === birthSp.month && birthSp.day && now.getDate() < birthSp.day);
        if (beforeBday) solarAge -= 1;
      }
      if (solarAge < 0) solarAge = 0;
    }

    if (solarAge === null && lunarAge === null) return null;
    const label =
      solarAge !== null && lunarAge !== null
        ? solarAge + ' tuổi (' + lunarAge + ' tuổi mụ)'
        : solarAge !== null
        ? solarAge + ' tuổi'
        : lunarAge + ' tuổi mụ';
    return {
      isDeceased: false,
      solarAge,
      lunarAge,
      label,
      short: (solarAge !== null ? solarAge : lunarAge) + 't'
    };
  }

  function extractYear(solarStr, lunarStr) {
    const sp = parseSolarDate(solarStr);
    if (sp && sp.year) return sp.year;
    const lp = parseLunarDate(lunarStr);
    if (lp && lp.year) return lp.year;
    return null;
  }

  function getTodayLunarInfo(date) {
    const d = date || new Date();
    const l = convertSolar2Lunar(d.getDate(), d.getMonth() + 1, d.getFullYear(), TIMEZONE);
    return {
      solarStr: formatSolar(d.getDate(), d.getMonth() + 1, d.getFullYear()),
      weekday: getWeekdayVN(d),
      lunar: l,
      lunarStr: formatLunar(l)
    };
  }

  GiaPha.lunar = {
    TIMEZONE,
    CAN,
    CHI,
    ANIMAL_SHORT,
    WEEKDAYS_VN,
    jdFromDate,
    jdToDate,
    getNewMoonDay,
    getSunLongitude,
    getLunarMonth11,
    getLeapMonthOffset,
    getLeapMonthOfYear,
    convertSolar2Lunar,
    convertLunar2Solar,
    getCanChiYear,
    getZodiacAnimal,
    getWeekdayVN,
    getBirthLunarInfo,
    computeAgeInfo,
    pad2,
    formatSolar,
    formatLunar,
    parseSolarDate,
    parseLunarDate,
    diffDays,
    stripTime,
    getNextLunarOccurrences,
    getNextSolarOccurrences,
    getUpcomingEvents,
    getAnnualCalendar,
    extractYear,
    getTodayLunarInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
