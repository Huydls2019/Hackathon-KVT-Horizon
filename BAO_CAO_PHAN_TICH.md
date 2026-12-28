# KVT Horizon — Báo cáo phân tích dự án

Ngày 23/12/2026 · Mã nguồn tại `8ca66bd` và các tệp hiện có trong thư mục làm việc.

## 1. Kết luận cho nhóm

**Có thể dùng KVT Control Tower để trình diễn quy trình điều phối xe lạnh.** Điểm thuyết phục nhất là khả năng giải thích vì sao một đơn được ghép hoặc bị chặn. Trước khi đưa số liệu lên slide, nhóm cần thống nhất kịch bản chi phí và đồng bộ ca kiểm thử Đà Nẵng với Excel. Hai khác biệt này có thể khiến giám khảo không tái hiện được kết quả.

Nên dùng **Jeju** để minh họa phép tính phát thải và **Đà Nẵng** để minh họa xung đột mùi. Số liệu là kết quả mô phỏng theo giả định. Dự án chưa chứng minh hiệu quả ngoài thực địa, mức giảm phát thải toàn chuỗi hay khả năng tự động điều phối đội xe theo dữ liệu trực tiếp.

## 2. Từ đề xuất đến sản phẩm

[Phạm vi đề tài](Team%208%20-%20KVT%20Horizon/Team8_KVT_Topic_Summary_VI.docx) kết hợp làm lạnh trước vào giờ thuận lợi của lưới điện và tận dụng xe quay về để nhận hàng tương thích. Đề xuất hướng tới đội xe hiện hữu, chủ hàng nhỏ và tài xế dùng điện thoại.

| Phần trình diễn | Bằng chứng trong dự án | Giới hạn khi thuyết trình |
|---|---|---|
| Bản đồ | [API mô phỏng](src/services/api.ts#L150) tải đường OSRM cục bộ, [RouteMap](src/components/RouteMap.tsx) phát lại hành trình | Hai chế độ dùng cùng đường về. Chưa chứng minh rút ngắn tuyến sau khi thêm đơn. |
| Lịch sạc và làm lạnh | [ChargingScheduler](src/components/ChargingScheduler.tsx) dùng khung giờ và biểu giá theo hành lang | Dữ liệu theo giờ được tạo trong [corridorData](src/mocks/corridorData.ts). Cần phân biệt mô phỏng với tín hiệu lưới điện trực tiếp. |
| Ghép hàng | [checkCompatibility](src/services/api.ts#L92) xét vùng nhiệt, mùi, hàng trước, tải trọng và pallet | Quyết định dựa trên quy tắc có thể giải thích. Chưa có bằng chứng về mô hình học máy được huấn luyện trong kho mã. |
| Tác động và tài xế | [getImpactMetrics](src/services/api.ts#L228) tính KPI, [submitDriverCheckIn](src/services/api.ts#L271) ghi ảnh và xác nhận | Ảnh mẫu không đủ để xác nhận phiếu rửa xe. Dữ liệu lưu tại trình duyệt, chưa có đồng bộ giữa tài xế và điều phối viên. |

Kiến trúc gồm React 19, TypeScript, Vite, Leaflet, Recharts và Three.js. [App](src/App.tsx) tổ chức trải nghiệm trình diễn. [Kiểu dữ liệu](src/types/kvt.ts) và lớp dịch vụ tách giao diện khỏi dữ liệu mẫu. `USE_MOCK = true` là cấu hình hiện tại. Các nhánh gọi `/api` mô tả điểm tích hợp, chưa có máy chủ tương ứng trong dự án.

## 3. Chênh lệch quan trọng nhất nằm ở chi phí

Đối chiếu [tham số ứng dụng](src/mocks/corridorData.ts#L21) với [TCO Verified EN, mục 2–4](Team%208%20-%20KVT%20Horizon/01_Master_Data/SEOK%20HO/BOSS/Team8_KVT_Part2_TCO_Verified_EN.docx). Cột TCO dùng Case A. Tên “Verified” là tên tài liệu nội bộ. Báo cáo chưa xác minh độc lập các đơn giá.

| Thông số | Ứng dụng | TCO Case A |
|---|---:|---:|
| Thời gian máy lạnh hoạt động | 10 giờ | 6 giờ |
| Dầu trước → sau | 30 → 18 lít | 15 → 9 lít |
| Điện dùng để làm lạnh trước | 33 kWh | 18 kWh |
| Giá điện trưa Jeju | 150 KRW/kWh | 150 KRW/kWh |
| Giá điện trưa Đà Nẵng | 1.900 VND/kWh | 1.814 VND/kWh |
| Cước Đà Nẵng trước → sau | 1.200.000 → 900.000 VND | 850.000 → 637.500 VND |
| **Tiết kiệm năng lượng ròng Jeju** | **17.490 KRW** | **8.520 KRW** |
| **Tiết kiệm năng lượng ròng Đà Nẵng** | **222.960 VND** | **110.178 VND** |

Cách tính cho một xe trong mỗi kịch bản là lấy số lít dầu giảm nhân đơn giá dầu rồi trừ chi phí điện. Ví dụ tại Đà Nẵng, ứng dụng tính 12 × 23.805 − 33 × 1.900 = 222.960 VND. TCO tính 6 × 23.805 − 18 × 1.814 = 110.178 VND/ngày. Cả hai cùng giảm 40% lượng dầu nhưng kết quả tiền ròng lệch hơn hai lần do thời gian và mức tiêu thụ khác nhau.

**Đề xuất** dùng Case A làm kịch bản cơ sở nếu nhóm chọn tài liệu TCO làm chuẩn. Giữ kịch bản 10 giờ riêng và hiển thị giả định bên cạnh KPI. Kiểm thử cả hai mức tiền ròng trước khi cập nhật slide. Tách lợi ích của nhà xe, phần giảm cước của chủ hàng và doanh thu nền tảng. Tóm tắt đề tài nêu hoa hồng 10–15% cùng thuê bao tháng, trong khi bảng TCO tính phí ghép 10%. Cần ghi rõ thuê bao có được tính trong lợi ích ròng công bố hay chưa.

## 4. Dữ liệu đơn hàng và độ tin cậy của KPI

[Excel gốc](Team%208%20-%20KVT%20Horizon/01_Master_Data/TANG/Team8_KVT_01_Master_Data_Orders_and_Rules_ENG.xlsx) có 10 đơn, 3 quy tắc và 4 ca kiểm thử. [Dữ liệu ứng dụng](src/mocks/corridorData.ts#L175) bổ sung ORD-11, đơn rau củ 450 kg chiều về Đà Nẵng.

- **TC-04 khác đầu vào.** Excel ghép ORD-07 với ORD-09. Mã ghép ORD-11 với ORD-09. ORD-07 đi giao buổi sáng, còn dịch vụ chỉ so các đơn cùng chiều. Thêm ORD-11 giúp minh họa hai đơn cùng chiều nhưng kết quả kiểm thử hiện tại không xác nhận nguyên bản TC-04. Nên giữ ca Excel để kiểm tra ảnh hưởng của hàng trước và đặt mã riêng cho ca cùng chiều. Ghi rõ trạng thái vệ sinh và mùi hàng trước ở từng ca.
- **Jeju có hai đơn tham chiếu.** ORD-04 và ORD-05 cộng 950 kg. Theo công thức trong [dịch vụ](src/services/api.ts#L236), xe van có (0,65 × 49,31 + 0,30 × 22,06) × 842 / 1.000 = **32,56 kg CO₂e**. Xe tải ghép có (0,65 × 27,08 + 0,30 × 12,49) × 191 / 1.000 = **4,08 kg CO₂e**. Tỷ lệ chạy rỗng là **5,9%**, bình quân gia quyền theo km đường về. Mô hình dùng km khứ hồi cho van và km chặng về cho xe tải. Cần kiểm tra tải thực trên từng đoạn và phần đường trùng trước khi công bố mức giảm.
- **Đơn mới có thể tăng tải nhưng không tăng CO₂e hiển thị.** Dịch vụ chỉ tính các đơn có đủ khoảng cách và tỷ lệ rỗng. Sau khi kiểm thử thêm 100 kg, Jeju có 2/3 đơn đủ dữ liệu, Đà Nẵng có 0/2. Nên luôn hiển thị số đơn được tính cạnh KPI. Giá trị `null` nghĩa là thiếu dữ liệu.
- **Thất thoát thực phẩm** là mục tiêu giảm 20–30% trong đề tài. Trường `foodLossReductionPercent` hiện trả về `null`. Cần đo lượng hư hỏng trước và sau trên cùng loại hàng để đánh giá mục tiêu này.

## 5. Thứ tự xử lý đề xuất

| Thời điểm | Việc cần làm | Tiêu chí hoàn thành |
|---|---|---|
| Trước chốt slide | Thống nhất TCO và nguồn dữ liệu TC-04 | Tái hiện được tiền tiết kiệm từng thị trường và truy được từng mã đơn về dữ liệu nguồn. |
| Trước demo | Chuẩn bị kịch bản Jeju, Đà Nẵng và bản dự phòng khi mất mạng | Thử trên máy chiếu, kiểm tra bản đồ, chữ, chuyển tab, tải ảnh thử và Reset Demo. Thư mục `04_Slides_and_Demo` hiện trống. |
| Trước thử nghiệm đội xe | Giới hạn hiệu lực phiếu vệ sinh theo xe, chuyến và lần chở hàng gần nhất | [hasConfirmedWashTicket](src/services/api.ts#L88) hiện chấp nhận bất kỳ phiếu hợp lệ nào của cùng hành lang còn lưu. Thêm kiểm thử phiếu cũ, khác xe và sau chuyến mới. |
| Trước thử nghiệm đội xe | Tách duyệt tương thích khỏi cho phép xuất phát | Hiện hàng nhạy cảm có thể được duyệt khi thiếu phiếu, chỉ thiếu chỉ dẫn dỡ trước. Nếu checklist bắt buộc theo kịch bản vận hành, phải kiểm tra lại tại bước xuất phát. |
| Trước báo cáo thực địa | Bổ sung dữ liệu quãng đường Đà Nẵng, nhật ký năng lượng và máy chủ lưu đơn | Có thể tái tính KPI từng chuyến từ dữ liệu gốc và kiểm tra trạng thái trên hai thiết bị. |

## 6. Kiểm tra kỹ thuật đã thực hiện

Dùng các thư viện đã cài sẵn và Node.js 22.17.0. Có thể chạy lại từ thư mục gốc với môi trường Node tương ứng.

```sh
npm run build
node tests/regression.mjs
node tests/scenes.mjs
```

| Kiểm tra | Kết quả |
|---|---|
| TypeScript và Vite | Đạt. Vite cảnh báo hai gói JavaScript sau thu gọn vượt 500 kB, gồm index khoảng 536 kB và Three.js khoảng 577 kB. |
| [Hồi quy](tests/regression.mjs) | Đạt kiểm tra ghép hàng, sức chứa, phát thải tham chiếu và 404 vị trí tuyến. |
| [Cảnh 3D](tests/scenes.mjs) | Đạt 20 chu kỳ mô phỏng khởi tạo và giải phóng cảnh. |

Node mặc định 18.19.1 gặp lỗi `crypto is not defined` khi tạo đơn trong kiểm thử hồi quy. Dùng Node 22.17.0 đã có trên máy để chạy thành công theo [README](README.md).

**Giới hạn đánh giá.** Đã đọc mã, kiểm tra bảng tính và đối chiếu các tài liệu chính gồm tóm tắt, đề xuất phần 1–3, Week 1, Q&A và TCO. Chưa rà soát từng bản dịch, chạy thử tương tác trên trình duyệt, đo GPU hay xác minh nguồn ngoài. Khi bắt đầu, Git đã ghi nhận thay đổi ở `package-lock.json` và thư mục `Team 8 - KVT Horizon/` chưa được theo dõi. Nếu bàn giao bằng Git, hãy kiểm tra riêng việc đính kèm tài liệu để các liên kết trong báo cáo hoạt động.
