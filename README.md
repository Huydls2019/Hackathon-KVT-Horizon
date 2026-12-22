# KVT Control Tower

Bản React và TypeScript dùng API mô phỏng. Mở thư mục chứa package.json trong Antigravity. Dùng Node.js 22.12+ và chạy từng lệnh sau.

```sh
npm ci
npm run dev
```

Kiểm tra mã, dữ liệu và vòng đời cảnh 3D

```sh
npm run build
node tests/regression.mjs
node tests/scenes.mjs
```

## Trình diễn

Chọn Jeju hoặc Đà Nẵng. Mở Enter Control Tower, Full Screen và Auto Demo. Mỗi tab chạy 10 giây. Phím 1–4 chuyển tab và tạm dừng khi đổi sang tab khác. Resume chạy tiếp. Reset Demo xóa dữ liệu thử đã lưu trên trình duyệt.

## Cách đọc số liệu

- Số đơn và khối lượng tính tất cả đơn ghép được duyệt. CO₂e chặng chiều và tỷ lệ chạy rỗng chỉ tính chặng có đủ dữ liệu tham chiếu. Đà Nẵng chưa có bộ khoảng cách đầy đủ. Giá trị thiếu được giữ là null.
- Hình học OSRM là dữ liệu có sẵn. Hai chế độ sử dụng cùng đường về tham chiếu. Không dùng demo để tuyên bố đã tối ưu quãng đường thực tế.
- Overview kiểm tra một đơn mẫu trên xe trống. Booking kiểm tra cả các đơn đã duyệt và trạng thái vệ sinh.
- Mock lưu trên trình duyệt. Nếu chuyển sang API ngoài cần đồng bộ referencePmFreightCo2eKg và referenceOrderCount trong ImpactKPIs.
- Nên thử trước trên laptop trình chiếu. Bản đồ nền và Google Fonts cần mạng. Khi mất mạng vẫn có đường đi cục bộ và font dự phòng.

## Cấu trúc

OverviewPage ghép CorridorFootprint, DailyOperations và OperatingConstraints. Bốn tab tải theo nhu cầu gồm RouteMap, ChargingScheduler, BackhaulBooking và ImpactAndDriver. Mã 3D nằm trong src/components/scenes. Dữ liệu mock, hợp đồng TypeScript và kiểm tra nghiệp vụ ở src/mocks, src/types và src/services.
