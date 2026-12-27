/* ============================================================================
 * js/default-data.js — Fallback JS mirror of data.json for file:// offline mode
 * ============================================================================ */
(function (root) {
  'use strict';
  const GiaPha = (root.GiaPha = root.GiaPha || {});

  GiaPha.defaultData = {
    meta: {
      familyName: 'Gia Phả Dòng Họ Nguyễn (Mẫu)',
      originPlace: 'Quê quán (Chỉnh sửa trong Cài đặt Dòng họ)',
      adminZalo: '',
      phaKy:
        'Đây là dữ liệu mẫu minh họa cho cuốn Gia phả điện tử. Chủ gia phả (Admin) hãy mở biểu tượng ổ khóa ở góc trên bên phải và chọn "Thiết lập dòng họ mới" để thay bằng thông tin dòng họ của gia đình mình.\n\nGia tộc lấy chữ "Hiếu – Nghĩa – Trung – Tín" làm gia phong, lấy sự hòa thuận anh em và hiếu học làm nền tảng truyền đời. Con cháu dù lập nghiệp nơi xa hay gần, hàng năm cứ đến ngày Giỗ Tổ 28 tháng 11 Âm lịch và dịp Thanh Minh đều tề tựu dâng hương tưởng nhớ tiên tổ.\n\nCuốn Gia phả điện tử này được biên soạn nhằm lưu giữ cội nguồn, giúp thế hệ trẻ dễ dàng tra cứu vai vế, nhớ ngày giỗ kỵ và kết nối tình thân dòng tộc.',
      rootId: 'm_001',
      viewerPasscode: '',
      updatedAt: '2026-12-23T08:00:00.000Z',
      version: 1
    },
    members: {
      m_001: {
        id: 'm_001',
        fullName: 'Nguyễn Văn Đức',
        alias: 'Cụ Tổ Phúc An',
        gender: 'M',
        avatar: '',
        birthSolar: '1920',
        birthLunar: 'Canh Thân',
        isDeceased: true,
        deathSolar: '22/12/2001',
        deathLunar: '28/11 Tân Tỵ',
        tombLocation: {
          address: 'Nghĩa trang quê nhà (Khu A — cập nhật địa chỉ trong Admin)',
          mapUrl: 'https://www.google.com/maps?q=21.0285,105.8542'
        },
        tags: ['Chi trưởng', 'Người có công'],
        albumUrl: 'https://photos.google.com',
        notes: 'Cụ Tổ khởi lập gia tộc (dữ liệu mẫu). Từng là bậc trưởng lão uy tín, khuyên răn con cháu giữ nếp gia phong hiếu học.'
      },
      m_002: {
        id: 'm_002',
        fullName: 'Trần Thị Hoa',
        alias: 'Cụ Bà Cả',
        gender: 'F',
        avatar: '',
        birthSolar: '1924',
        birthLunar: 'Giáp Tý',
        isDeceased: true,
        deathSolar: '28/04/2010',
        deathLunar: '15/03 Canh Dần',
        tombLocation: {
          address: 'Nghĩa trang quê nhà (Cạnh phần mộ Cụ Tổ — cập nhật trong Admin)',
          mapUrl: 'https://www.google.com/maps?q=21.0285,105.8542'
        },
        tags: ['Chi trưởng'],
        albumUrl: '',
        notes: 'Hiền nội trợ đảm đang, suốt đời tần tảo nuôi dạy con cháu trưởng thành. Sinh hạ được một trai một gái (ông Hùng, bà Hạnh).'
      },
      m_003: {
        id: 'm_003',
        fullName: 'Lê Thị Mai',
        alias: 'Cụ Bà Hai',
        gender: 'F',
        avatar: '',
        birthSolar: '1932',
        birthLunar: 'Nhâm Thân',
        isDeceased: true,
        deathSolar: '05/01/2017',
        deathLunar: '08/12 Bính Thân',
        tombLocation: {
          address: 'Nghĩa trang quê nhà (Khu B — cập nhật địa chỉ trong Admin)',
          mapUrl: 'https://www.google.com/maps?q=21.0285,105.8542'
        },
        tags: [],
        albumUrl: '',
        notes: 'Người vợ thứ hai của Cụ Tổ, khéo léo và hết lòng yêu thương hòa thuận cùng gia đình nhánh cả.'
      },
      m_004: {
        id: 'm_004',
        fullName: 'Nguyễn Văn Hùng',
        alias: 'Trưởng chi Hùng',
        gender: 'M',
        avatar: '',
        birthSolar: '28/12/1950',
        birthLunar: '20/11 Canh Dần',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: ['Chi trưởng'],
        albumUrl: '',
        notes: 'Trưởng nam của Cụ Tổ và Cụ Bà Cả. Nguyên giáo viên, hiện đang trông coi nhà thờ họ.'
      },
      m_005: {
        id: 'm_005',
        fullName: 'Nguyễn Thị Hạnh',
        alias: 'Bà Hai Hạnh',
        gender: 'F',
        avatar: '',
        birthSolar: '14/06/1954',
        birthLunar: '14/05 Giáp Ngọ',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Con gái thứ của Cụ Bà Cả, nguyên y sĩ, luôn tận tâm gắn kết con cháu trong họ.'
      },
      m_006: {
        id: 'm_006',
        fullName: 'Nguyễn Văn Dũng',
        alias: 'Út Dũng',
        gender: 'M',
        avatar: '',
        birthSolar: '12/01/1960',
        birthLunar: '14/12 Kỷ Hợi',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Con trai của Cụ Bà Hai, kỹ sư nghỉ hưu.'
      },
      m_007: {
        id: 'm_007',
        fullName: 'Phạm Thị Lan',
        alias: '',
        gender: 'F',
        avatar: '',
        birthSolar: '09/09/1953',
        birthLunar: '02/08 Quý Tỵ',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Vợ ông Nguyễn Văn Hùng, đảm đang chu đáo việc giỗ chạp trong họ.'
      },
      m_008: {
        id: 'm_008',
        fullName: 'Đỗ Minh Tuấn',
        alias: '',
        gender: 'M',
        avatar: '',
        birthSolar: '20/04/1952',
        birthLunar: '26/03 Nhâm Thìn',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: ['Ở rể'],
        albumUrl: '',
        notes: 'Chồng bà Nguyễn Thị Hạnh, làm rể dòng họ từ năm 1979, nhiệt tình gánh vác công việc chung của gia tộc.'
      },
      m_009: {
        id: 'm_009',
        fullName: 'Hoàng Thị Thu',
        alias: '',
        gender: 'F',
        avatar: '',
        birthSolar: '04/03/1963',
        birthLunar: '09/02 Quý Mão',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Vợ ông Nguyễn Văn Dũng, giáo viên tiểu học nghỉ hưu.'
      },
      m_010: {
        id: 'm_010',
        fullName: 'Nguyễn Văn Minh',
        alias: 'Đích tôn Minh',
        gender: 'M',
        avatar: '',
        birthSolar: '18/01/1978',
        birthLunar: '10/12 Đinh Tỵ',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: ['Đích tôn', 'Chi trưởng'],
        albumUrl: 'https://photos.google.com',
        notes: 'Cháu đích tôn dòng họ. Người quản trị và số hóa cuốn Gia phả điện tử này.'
      },
      m_011: {
        id: 'm_011',
        fullName: 'Nguyễn Thị Thảo',
        alias: '',
        gender: 'F',
        avatar: '',
        birthSolar: '05/05/1982',
        birthLunar: '12/04 Nhâm Tuất',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Con gái ông Hùng và bà Lan, bác sĩ nội khoa.'
      },
      m_012: {
        id: 'm_012',
        fullName: 'Đỗ Quang Huy',
        alias: '',
        gender: 'M',
        avatar: '',
        birthSolar: '19/11/1984',
        birthLunar: '27/10 Giáp Tý',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Con trai bà Hạnh và ông Tuấn, kiến trúc sư.'
      },
      m_013: {
        id: 'm_013',
        fullName: 'Nguyễn Văn Khoa',
        alias: '',
        gender: 'M',
        avatar: '',
        birthSolar: '03/02/1988',
        birthLunar: '16/12 Đinh Mão',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: ['Con nuôi'],
        albumUrl: '',
        notes: 'Con nuôi được vợ chồng ông Dũng hết mực thương yêu.'
      },
      m_014: {
        id: 'm_014',
        fullName: 'Nguyễn Thị Ngọc',
        alias: '',
        gender: 'F',
        avatar: '',
        birthSolar: '25/07/1991',
        birthLunar: '14/06 Tân Mùi',
        isDeceased: false,
        deathSolar: '',
        deathLunar: '',
        tombLocation: { address: '', mapUrl: '' },
        tags: [],
        albumUrl: '',
        notes: 'Con gái ông Dũng và bà Thu, giảng viên đại học.'
      }
    },
    unions: [
      { id: 'u_001', mainMemberId: 'm_001', spouseId: 'm_002', order: 1, label: 'Vợ cả', childrenIds: ['m_004', 'm_005'] },
      { id: 'u_002', mainMemberId: 'm_001', spouseId: 'm_003', order: 2, label: 'Vợ hai', childrenIds: ['m_006'] },
      { id: 'u_003', mainMemberId: 'm_004', spouseId: 'm_007', order: 1, label: 'Vợ cả', childrenIds: ['m_010', 'm_011'] },
      { id: 'u_004', mainMemberId: 'm_005', spouseId: 'm_008', order: 1, label: 'Chồng', childrenIds: ['m_012'] },
      { id: 'u_005', mainMemberId: 'm_006', spouseId: 'm_009', order: 1, label: 'Vợ cả', childrenIds: ['m_013', 'm_014'] }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
