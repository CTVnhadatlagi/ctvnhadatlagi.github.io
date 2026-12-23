/* =========================================================
   DỮ LIỆU WEB — CHỈ CẦN SỬA FILE NÀY
   =========================================================
   1) Thông tin liên hệ: sửa trong CONTACT.
   2) Thêm lô đất: chép một khối mẫu ở cuối file, bỏ dấu // ,
      điền thông tin rồi dán vào trong LISTINGS = [ ... ].
   3) Tọa độ (lat, lng): mở Google Maps, nhấn giữ vào vị trí lô đất,
      chép 2 số hiện ra (vd 10.6612, 107.7701).
   4) Đường viền lô đất (polygon — không bắt buộc): để vẽ đúng hình lô
      trên bản đồ 3D, mở Google Maps, nhấn giữ từng góc của lô đất rồi
      chép 2 số (vĩ độ, kinh độ) theo thứ tự đi vòng quanh mép lô (cùng
      hoặc ngược chiều kim đồng hồ, không đi chéo qua giữa lô). Không
      cần lặp lại góc đầu tiên. Chưa có thì để null, web tự vẽ ô vuông.
   5) Ảnh: chép ảnh vào thư mục assets/img/ rồi ghi tên file vào images.
   6) Người liên hệ của từng lô (contact): "vu" = bác Vũ (mặc định),
      "huong" = chỉ cô Hương, "ca_hai" = đất chung, hiện cả hai người.
      Đổi tên hay số thì sửa trong PEOPLE.
   ========================================================= */

const CONTACT = {
  name: "Chung Trường Vũ",
  title: "Môi giới & tư vấn nhà đất La Gi",
  phone: "0909584526",
  phoneDisplay: "0909 584 526",
  zalo: "0909584526",
  address: "Tổ dân phố Tân Bình, phường La Gi, tỉnh Lâm Đồng",
  // Tọa độ văn phòng. Để null nếu chưa muốn hiện ghim văn phòng trên bản đồ.
  office: null, // vd: { lat: 10.6600, lng: 107.7700 }
};

// Người liên hệ của từng lô đất
const PEOPLE = {
  vu: { name: CONTACT.name, greet: "anh Vũ", phone: CONTACT.phone, phoneDisplay: CONTACT.phoneDisplay, zalo: CONTACT.zalo },
  huong: { name: "Nguyễn Thị Hương", greet: "cô Hương", phone: "0987402944", phoneDisplay: "0987 402 944", zalo: "0987402944" },
};
const LOT_CONTACTS = {
  vu: [PEOPLE.vu],
  huong: [PEOPLE.huong],
  ca_hai: [PEOPLE.vu, PEOPLE.huong],
};

// Tâm bản đồ mặc định: khu vực La Gi
const MAP_CENTER = { lat: 10.6610, lng: 107.7700, zoom: 13 };

// Các loại đất dùng cho bộ lọc
const LAND_TYPES = ["Đất ở (ODT)", "Đất vườn / CLN", "Đất nông nghiệp", "Đất ven biển", "Nhà + đất"];

const LISTINGS = [
  // Chưa có lô nào. Bác Vũ gửi thông tin thì thêm vào đây.
];

/* ---------- KHỐI MẪU (chép, bỏ dấu //, sửa lại) ----------
  {
    id: "LG001",                         // mã lô, không trùng
    title: "Đất mặt tiền đường Thống Nhất",
    type: "Đất ở (ODT)",                 // một trong LAND_TYPES
    area: 150,                           // m²
    front: 5,                            // mặt tiền (m), không có thì để null
    price: 1850000000,                   // giá (đồng). Thỏa thuận thì để null
    location: "Phường La Gi",            // khu vực hiển thị
    lat: 10.6612, lng: 107.7701,         // tọa độ trên bản đồ
    polygon: null,                       // các góc lô đất đi vòng quanh mép: [[10.6610, 107.7699], [10.6610, 107.7702], [10.6614, 107.7702], [10.6614, 107.7699]] — chưa có thì để null
    legal: "Sổ hồng riêng",              // pháp lý
    status: "Đang bán",                  // Đang bán | Đã cọc | Đã bán
    images: ["lg001-1.jpg"],             // ảnh trong assets/img/
    description: "Đường nhựa 12m, gần biển, khu dân cư đông.",
    featured: true,                      // true = nổi bật
    contact: "vu"                        // người liên hệ: vu | huong | ca_hai
  },
----------------------------------------------------------- */
