# Nhà Đất La Gi — Chung Trường Vũ

Web tĩnh (HTML/CSS/JS) giới thiệu và rao bán đất tại La Gi, Lâm Đồng.
Liên hệ: Chung Trường Vũ · 0909 584 526 · TDP Tân Bình, phường La Gi, tỉnh Lâm Đồng.

## Cấu trúc
```
datlagi/
├── index.html            Trang chính
├── assets/css/style.css  Giao diện
├── assets/js/listings.js DỮ LIỆU: liên hệ + danh sách lô đất (chỉ cần sửa file này)
├── assets/js/main.js     Bản đồ, bộ lọc, chi tiết lô
└── assets/img/           Logo, ảnh share Facebook, ảnh lô đất
```

## Xem thử trên Mac
Mở `index.html` bằng Safari/Chrome (nhấp đúp). Cần có mạng để tải bản đồ.

## Thêm lô đất
1. Mở `assets/js/listings.js`.
2. Chép khối mẫu ở cuối file, bỏ `//`, điền thông tin, dán vào `LISTINGS = [ ... ]`.
3. Lấy tọa độ: Google Maps → nhấn giữ vị trí lô → chép 2 số `lat, lng`.
4. Chép ảnh vào `assets/img/`, ghi tên file vào `images`.

## Ghim văn phòng trên bản đồ
Trong `CONTACT`, đổi `office: null` thành `office: { lat: ..., lng: ... }`.

## Đưa lên mạng (miễn phí)
GitHub Pages giống web Loopi: tạo repo mới, đẩy thư mục này lên, Settings → Pages → Deploy from branch `main`.

## Đã có
- Bản đồ Esri: vệ tinh kèm tên đường, chỉ vệ tinh, hoặc chỉ bản đồ, ghim giá từng lô, danh sách đồng bộ với bản đồ
- Tìm theo từ khóa, lọc loại đất / giá / diện tích, sắp xếp
- Trang chi tiết lô: ảnh, pháp lý, đơn giá/m², nút gọi, Zalo, chỉ đường
- Nút gọi & Zalo nổi trên điện thoại, form nhờ tư vấn qua Zalo
- Chạy tốt trên điện thoại


## Đăng Facebook / Zalo
1. Có địa chỉ web rồi thì mở `index.html`, thay 2 chỗ `https://DIA-CHI-WEB` bằng địa chỉ thật.
2. Dán link vào https://developers.facebook.com/tools/debug/ và bấm Scrape Again để Facebook lấy ảnh mới.
3. Đăng riêng một lô: mở lô đó, bấm "Chia sẻ lô này" (link dạng `?lo=LG001`).
4. Ảnh đại diện fanpage: `assets/img/logo-vuong.png`.
