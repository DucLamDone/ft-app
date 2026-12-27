/* ============================================================================
 * js/ics.js — RFC 5545 .ics Calendar Export (10-Year Precomputed Lunar Giỗ)
 * Compatible with Apple Calendar (iPhone) and Google Calendar (Android).
 * Two VALARMs per event: 3 days before & 1 day before at 08:00 UTC+7 (= 01:00Z)
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  function p2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatICalDate(d) {
    return '' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
  }

  function addDays(d, delta) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
  }

  function formatUTCTriggerAt8AMVN(targetDate) {
    // 08:00 UTC+7 (Asia/Ho_Chi_Minh) == 01:00:00Z same calendar date
    const utc = new Date(Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 1, 0, 0));
    return (
      '' +
      utc.getUTCFullYear() +
      p2(utc.getUTCMonth() + 1) +
      p2(utc.getUTCDate()) +
      'T' +
      p2(utc.getUTCHours()) +
      p2(utc.getUTCMinutes()) +
      p2(utc.getUTCSeconds()) +
      'Z'
    );
  }

  function escapeText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  function makeStamp() {
    const now = new Date();
    return (
      '' +
      now.getUTCFullYear() +
      p2(now.getUTCMonth() + 1) +
      p2(now.getUTCDate()) +
      'T' +
      p2(now.getUTCHours()) +
      p2(now.getUTCMinutes()) +
      p2(now.getUTCSeconds()) +
      'Z'
    );
  }

  function buildEventLines(opts) {
    const startDate = opts.solarDate;
    const endDate = addDays(startDate, 1);
    const d3 = addDays(startDate, -3);
    const d1 = addDays(startDate, -1);

    const lines = [
      'BEGIN:VEVENT',
      'UID:' + opts.uid,
      'DTSTAMP:' + opts.stamp,
      'DTSTART;VALUE=DATE:' + formatICalDate(startDate),
      'DTEND;VALUE=DATE:' + formatICalDate(endDate),
      'SUMMARY:' + escapeText(opts.summary),
      'DESCRIPTION:' + escapeText(opts.description),
      'TRANSP:TRANSPARENT',
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + escapeText('Nhắc trước 3 ngày: ' + opts.summary),
      'TRIGGER;VALUE=DATE-TIME:' + formatUTCTriggerAt8AMVN(d3),
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + escapeText('Nhắc trước 1 ngày: ' + opts.summary),
      'TRIGGER;VALUE=DATE-TIME:' + formatUTCTriggerAt8AMVN(d1),
      'END:VALARM',
      'END:VEVENT'
    ];
    return lines;
  }

  function buildMemberGioEvents(member, familyName, years, fromDate, stamp) {
    const lunar = GiaPha.lunar;
    let lp = lunar.parseLunarDate(member.deathLunar);
    if ((!lp || !lp.day || !lp.month) && member.deathSolar) {
      const sp = lunar.parseSolarDate(member.deathSolar);
      if (sp && sp.day && sp.month && sp.year) {
        const conv = lunar.convertSolar2Lunar(sp.day, sp.month, sp.year, lunar.TIMEZONE);
        lp = { day: conv.day, month: conv.month, year: conv.year };
      }
    }
    if (!lp || !lp.day || !lp.month) return [];

    const occs = lunar.getNextLunarOccurrences(lp.day, lp.month, years || 10, fromDate);
    const events = [];
    occs.forEach((occ) => {
      const summary = 'Giỗ ' + member.fullName + ' (' + p2(occ.lunarDay) + '/' + p2(occ.lunarMonth) + ' ÂL)';
      const descParts = [
        familyName ? 'Gia phả: ' + familyName : '',
        'Ngày giỗ Âm lịch: ' + p2(lp.day) + '/' + p2(lp.month) + ' (năm ' + occ.canChiYear + ')',
        'Ngày Dương lịch: ' + lunar.formatSolar(occ.solarDay, occ.solarMonth, occ.solarYear)
      ];
      if (occ.fellBack) {
        descParts.push('Lưu ý: Tháng Âm năm này thiếu (29 ngày), tự động nhắc vào ngày 29 ÂL.');
      }
      if (member.tombLocation && member.tombLocation.address) {
        descParts.push('Nơi an táng: ' + member.tombLocation.address);
      }
      if (member.tombLocation && member.tombLocation.mapUrl) {
        descParts.push('Bản đồ: ' + member.tombLocation.mapUrl);
      }
      events.push(
        buildEventLines({
          uid: 'gio-' + member.id + '-' + occ.lunarYear + '@giapha.local',
          stamp,
          solarDate: occ.solarDate,
          summary,
          description: descParts.filter(Boolean).join('\n')
        })
      );
    });
    return events;
  }

  function buildMemberBirthdayEvents(member, familyName, years, fromDate, stamp) {
    const lunar = GiaPha.lunar;
    const sp = lunar.parseSolarDate(member.birthSolar);
    if (!sp || !sp.day || !sp.month) return [];

    const occs = lunar.getNextSolarOccurrences(sp.day, sp.month, years || 10, fromDate);
    const events = [];
    occs.forEach((occ) => {
      const age = sp.year ? occ.solarYear - sp.year : null;
      const summary = 'Sinh nhật ' + member.fullName + (age !== null ? ' (' + age + ' tuổi)' : '');
      const descParts = [
        familyName ? 'Gia phả: ' + familyName : '',
        'Ngày sinh: ' + member.birthSolar + (member.birthLunar ? ' (' + member.birthLunar + ')' : '')
      ];
      events.push(
        buildEventLines({
          uid: 'bday-' + member.id + '-' + occ.solarYear + '@giapha.local',
          stamp,
          solarDate: occ.solarDate,
          summary,
          description: descParts.filter(Boolean).join('\n')
        })
      );
    });
    return events;
  }

  function wrapCalendar(calName, eventArrays) {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Gia Pha Dong Ho//Vietnamese Offline PWA//VI',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + escapeText(calName || 'Lịch Gia Phả'),
      'X-WR-TIMEZONE:Asia/Ho_Chi_Minh'
    ];
    eventArrays.forEach((arr) => {
      arr.forEach((line) => lines.push(line));
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  function generateMemberICS(member, familyName, options) {
    const opts = options || {};
    const years = opts.years || 10;
    const fromDate = opts.fromDate || new Date();
    const stamp = makeStamp();
    const events = member.isDeceased
      ? buildMemberGioEvents(member, familyName, years, fromDate, stamp)
      : buildMemberBirthdayEvents(member, familyName, years, fromDate, stamp);
    if (events.length === 0) return null;
    const title = member.isDeceased ? 'Giỗ ' + member.fullName : 'Sinh nhật ' + member.fullName;
    return wrapCalendar(title, events);
  }

  function generateFamilyICS(data, options) {
    const opts = options || {};
    const years = opts.years || 10;
    const fromDate = opts.fromDate || new Date();
    const includeBirthdays = opts.includeBirthdays !== false;
    const includeGio = opts.includeGio !== false;
    const familyName = (data.meta && data.meta.familyName) || 'Gia Phả Dòng Họ';
    const stamp = makeStamp();
    const allEvents = [];

    Object.keys((data && data.members) || {}).forEach((id) => {
      const m = data.members[id];
      if (!m) return;
      if (m.isDeceased && includeGio) {
        allEvents.push.apply(allEvents, buildMemberGioEvents(m, familyName, years, fromDate, stamp));
      } else if (!m.isDeceased && includeBirthdays) {
        allEvents.push.apply(allEvents, buildMemberBirthdayEvents(m, familyName, years, fromDate, stamp));
      }
    });
    return wrapCalendar('Lịch Giỗ & Sinh nhật — ' + familyName, allEvents);
  }

  function downloadICS(content, filename) {
    if (!content) return false;
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'lich-gia-pha.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 8000);
    return true;
  }

  GiaPha.ics = {
    generateMemberICS,
    generateFamilyICS,
    downloadICS,
    formatUTCTriggerAt8AMVN
  };
})(typeof window !== 'undefined' ? window : globalThis);
