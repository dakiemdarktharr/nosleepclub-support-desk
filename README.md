# NoSleepClub Support Desk — MLAI Hackathon 2026

🏆 **First Prize · VNG AI Agent track · MLAI Hackathon 2026**

Built by **NoSleepClub**, this Support Desk project won first prize in the VNG-led AI Agent track at MLAI Hackathon 2026. The competition began with nearly 200 teams. [Read HUTECH's official results announcement](https://www.facebook.com/hutechuniversity/posts/pfbid02aDmtNL88SKFYwZUSW7gRMWut1BLRCKFEPxb2ZkhA3j2vRQx8P5epe2AaP63dhZ82l).

Support Desk chung giúp nhân viên mô tả vấn đề công việc, nhận hướng dẫn an toàn và chuyển đúng bộ phận cùng lịch sử hội thoại. Không cần biết thuật ngữ kỹ thuật để gửi yêu cầu.

**[Mở ứng dụng](https://vng-support.vercel.app)** · **[Gửi hỗ trợ](https://vng-support.vercel.app/guest)** · **[Hướng dẫn sử dụng](docs/USAGE.md)** · **[Vận hành](RUNBOOK.md)** · **[Kiến trúc](docs/ARCHITECTURE.md)**

Dự án thuộc **MLAI Hackathon 2026 — The Escalation Referee**. Phiên bản trình diễn dùng đăng nhập bằng ID; tài khoản IT cần thêm mã bí mật quản trị. Người chưa đăng nhập quản trị vẫn thử được màn hình hỗ trợ, nhưng chỉ trên dữ liệu mẫu riêng của trình duyệt đó ([chi tiết](#dữ-liệu-mẫu-và-quyền-truy-cập)). Policy và quyền là cơ chế mô phỏng của dự án, chưa phải quy định chính thức của VNG; app không tự thực thi thay đổi IAM, cloud hoặc database bên ngoài.

## Bắt đầu

| Vai trò | Thao tác |
| --- | --- |
| Người cần hỗ trợ | Chọn **Đăng nhập không cần tài khoản** để dùng ngay; hoặc **Tôi cần hỗ trợ** để đăng nhập bằng ID đã cấp. |
| Nhân viên mới | Chọn **Nhân viên mới?**, gửi đơn cấp ID và lưu liên kết theo dõi riêng. |
| Nhân viên hỗ trợ | Chọn **Dành cho Admin → Yêu cầu cần xử lý**. Chưa đăng nhập: thử trên dữ liệu mẫu. Hồ sơ đã lưu: đăng nhập ID IT kèm mã bí mật quản trị. |
| Người trình diễn | Chọn **Dành cho Admin → Kiểm thử** để chạy tình huống hoặc nhập câu hỏi mới. |

1. Mô tả vấn đề bằng lời hoặc chọn theo danh mục.
2. Xem lại nội dung đã hiểu, hướng dẫn hoặc câu hỏi bổ sung. Bản xem trước chưa tạo hồ sơ.
3. Xác nhận gửi để lưu yêu cầu, hỏi tiếp và phản hồi kết quả.
4. Khách có thể xem **Yêu cầu đã gửi** khi quay lại chế độ không cần tài khoản hoặc trang **Theo dõi yêu cầu** trong cùng trình duyệt, kể cả sau khi vào Admin. Giữ liên kết hoặc mã đầy đủ để mở ở trình duyệt khác. Mã ngắn `HT-…` giúp nhân viên tìm hồ sơ.

## Giao diện và chuyển động

Navi điều khiển một tổng đài 3D (three.js): gõ câu hỏi, bấm ổ cắm hoặc kéo phích để nối tới IT, Commercial, HR hay một nhân viên. Tổng đài đi theo người dùng qua các trang; dây ở trang đầu dài thêm khi cuộn xuống và không rút lại. Website mặc định tiếng Anh, có nút **EN/VI**. `npm run build:html` tạo `out/index.html`, một file mở được bằng cách bấm đúp, chạy với dữ liệu mẫu.

Thanh chờ không hiển thị phần trăm hay thời gian hoàn tất giả. Chuyển động dùng màu cam VNG `#F05A22`, giữ Nunito, hỗ trợ bàn phím/touch và `prefers-reduced-motion`; không trì hoãn lời gọi API để trình diễn hiệu ứng. Nếu mạng treo quá 60 giây, app báo chưa nhận được xác nhận và giữ nội dung để kiểm tra trạng thái hoặc thử lại.

Ảnh dưới chụp từ bản chạy local với dữ liệu giả lập và provider mock. Đây là minh họa giao diện, không phải bằng chứng inference AI thật hoặc phản hồi người dùng.

[![Trang đầu: Navi và tổng đài bốn đường dây](docs/images/switchboard-home-desktop.png)](docs/images/switchboard-home-desktop.png)

| Câu trả lời trước khi gửi | Trang đầu trên điện thoại |
| --- | --- |
| ![Navi trả lời câu hỏi VPN, chưa lưu yêu cầu](docs/images/switchboard-answer.png) | ![Trang đầu trên màn hình mobile](docs/images/switchboard-home-mobile.png) |

[Chi tiết hiệu ứng, nguồn tham khảo và kiểm thử](docs/UI-MOTION.md).

## Hỗ trợ hàng loạt và giám sát tự động

- **Ba ban xử lý: IT, Commercial, HR**: Luna phân loại nhu cầu, server kiểm tra evidence/policy và đưa yêu cầu vào đúng tab. IT bao gồm thiết bị, engineering, DevOps, dữ liệu và an ninh mạng; các chuyên môn thương mại và dịch vụ nhân viên được gom nội bộ vào Commercial/HR. Bộ **Support Desk expansion** trong Kiểm thử có 30 tình huống kiểm tra cả ban tiếp nhận, thẩm quyền, phản hồi và dữ liệu lưu lại. [Phạm vi và đánh giá production-readiness](docs/SUPPORT-DESK-EXPANSION.md). Tab điều phối demo chưa phải phân quyền tổ chức; phiên ID-only/reviewer công khai chỉ dành cho dữ liệu giả lập.

- **Trả lời chung**: hàng đợi hiện nhóm như **7 yêu cầu về lỗi kết nối VPN**. Mở nhóm để xem từng yêu cầu và nhập một câu trả lời cho toàn bộ người gửi. Tin nhắn hiện ở hồ sơ theo dõi của từng người, giữ trạng thái riêng. Nhóm thay đổi thì tải lại trước khi gửi. [Cách dùng và hợp đồng gửi](docs/GROUP-REPLIES.md).

- **Nhóm từ bộ test cache**: chạy 42 câu để tạo bốn nhóm 7 yêu cầu và 14 hồ sơ đối chứng trong hàng đợi, nhãn **Case Verify**. Bấm **Xem yêu cầu cần xử lý** để mở đúng lần chạy và trả lời chung. Lần chạy cũ dùng cùng nút để bổ sung hồ sơ còn thiếu. [Chi tiết](docs/TEST-CACHE-SYSTEM.md).

- **Chi tiết yêu cầu gọn hơn**: mặc định chỉ hiện **Yêu cầu nguyên văn** (đã che thông tin nhạy cảm) và **Tóm tắt yêu cầu** bằng Luna. Bản tóm tắt có dẫn chứng kiểm tra trên nội dung đã lưu, giữ thông tin bổ sung/phủ định; không dùng để quyết định quyền hay tự gửi cho người yêu cầu. Nếu AI lỗi, nguyên văn và thao tác xử lý vẫn dùng được. Mở **Xem lịch sử & bằng chứng** để xem hướng dẫn đã gửi, phòng ban, thời điểm, policy, audit và sentiment. Cache tóm tắt riêng từng hồ sơ/nội dung/model trong 24 giờ, không chia sẻ giữa các hồ sơ.

- **Admin → Đã xử lý tự động**: xem cả hồ sơ từng được auto-approve, kể cả đã hoàn tất hoặc đã chuyển người. Đối chiếu evidence, hướng dẫn và audit trước khi điều chỉnh theo guard hiện có.
- **Hai gợi ý xử lý tự động** xuất hiện khi mở hồ sơ reviewer, đều gồm phương án xử lý đầy đủ, bước kiểm tra kết quả và điều kiện dừng. Luna soạn toàn bộ hai tin nhắn; server kiểm tra đủ các bước và trả nguyên văn. Chọn gợi ý hoặc tự nhập rồi bấm **Gửi cho người gửi** để gửi tin nhắn, giữ nguyên trạng thái hồ sơ, kể cả khi hồ sơ còn thiếu dữ kiện. Bấm **Hỏi thêm thông tin** để soạn một tin nhắn ngắn nêu rõ dữ kiện thiếu, sửa nếu cần rồi bấm **Gửi yêu cầu bổ sung** để chuyển hồ sơ sang chờ bổ sung. Việc soạn chưa gửi tin hoặc đổi trạng thái. Tin nhắn được lưu cùng audit và hiện trên trang theo dõi; lỗi AI có mẫu dự phòng ghi đúng nguồn. [Hợp đồng gửi tin nhắn](docs/REVIEWER-MESSAGES.md) · [Hợp đồng và bộ test cache](docs/GUEST-REVIEW-CACHE.md).
- **Sự cố chung**: với mô tả ngắn như “Sự cố sập mạng” hoặc “Cúp điện công ty”, nhập cùng mã khu vực với đồng nghiệp. Cùng loại sự cố và khu vực được liên kết trong tối đa 24 giờ; thiếu khu vực thì giữ yêu cầu riêng. Admin cập nhật “đang kiểm tra / đang theo dõi / đã khắc phục” một lần cho cả nhóm; mỗi người nhận thông tin qua màn hình theo dõi, vẫn giữ mã và trạng thái riêng. Bỏ chọn “Gộp yêu cầu cùng vấn đề” để xem từng hồ sơ. Không có email/push notification.
- **Cache câu trả lời và hướng giải quyết 7 ngày**: lưu cả nội dung trả lời và các bước xử lý. Yêu cầu VPN/Wi-Fi/máy in cùng ý có thể dùng lại bản đã lưu; hướng dẫn AI có ngữ cảnh Windows/macOS hoặc VPN timeout được tách theo triệu chứng và nền tảng. Khi trúng cache hợp lệ, không gọi model để phân tích/tạo lại câu trả lời; facts và policy vẫn được kiểm tra cho yêu cầu mới. Thay policy/hướng dẫn/model tương ứng làm mất hiệu lực bản cũ. Nội dung riêng tư, quyền, yêu cầu nhiều việc, Verify và phản hồi tiếp tục xử lý lỗi đi qua luồng riêng. [Hợp đồng và cách kiểm chứng](docs/ANSWER-REUSE-CACHE.md).
- **Sentiment**: ghi nhận cảm xúc tách khỏi quyết định. Lặp cùng câu bực bội không gọi AI hoặc tạo audit lặp; không tự tăng ưu tiên hay chuyển người chỉ vì nhãn negative. Nhu cầu hỗ trợ trực tiếp vẫn được tôn trọng. Số lần báo chưa xử lý được là tự báo cáo, không phải bằng chứng người gửi đã thực hiện thao tác; không gán nhãn người dùng “gian dối”.
- **Tiến độ Verify**: thanh cam VNG chuyển động theo số ca thực sự đã có kết quả, gồm cả PASS/FAIL. Lúc khởi tạo/đọc lại server, hiển thị đang chờ thay vì phần trăm giả. Hỗ trợ giảm chuyển động, giữ kết quả khi lỗi và tiếp tục lượt chạy.

Ảnh minh họa tính năng mới từ E2E local, provider mock, hồ sơ giả lập:

| Gợi ý tin nhắn cho reviewer | Cập nhật sự cố chung trên hồ sơ riêng |
| --- | --- |
| ![Ba bản nháp tin nhắn, chỉ gửi sau khi xác nhận](docs/images/batch-review-drafts.png) | ![Cập nhật sự cố có thời điểm, giữ mã theo dõi riêng](docs/images/batch-incident-tracker.png) |

![Tiến độ Verify cập nhật theo kết quả thực tế](docs/images/verify-progress.png)

![Phiên khách hiển thị phòng ban được chọn ngẫu nhiên, không có ô chọn phòng ban](docs/images/guest-department.png)

[Hợp đồng và giới hạn](docs/BATCH-SUPPORT-CONTRACT.md) · [Báo cáo kiểm thử](docs/BATCH-SUPPORT-VALIDATION.md).

## Kiểm chứng Production ngày 17/10/2026

Đã đồng bộ 40/40 phòng ban và giữ nguyên quyền. Trên commit 6edafe2: tóm tắt Luna thật 3/3 ca, cache sau reload 3/3, tin nhắn reviewer đến đúng hồ sơ người gửi 3/3. Gợi ý trả lời ở lượt này: 1 bộ từ Luna, 2 bộ dùng mẫu dự phòng; không coi fallback là model thành công. Đã dọn chính xác các ID thử. [Báo cáo, kiểm thử và giới hạn](docs/DEPARTMENTS-LUNA-PRODUCTION-2026-10-17.md).

Ảnh dưới chụp **Production với dữ liệu giả lập**, bản tóm tắt do OpenAI/gpt-6-luna trả về; không phải feedback người dùng thật.

[![Chi tiết reviewer chỉ hiện nguyên văn và tóm tắt bằng Luna](docs/images/review-summary-desktop.png)](docs/images/review-summary-desktop.png)

[Ảnh giao diện trên điện thoại](docs/images/review-summary-mobile.png).

## ID demo

Có **41 ID đang hoạt động**: 1 tài khoản IT và 40 tài khoản nhân viên bên dưới. Tất cả tên, vị trí và đích tài nguyên trong bộ này là **dữ liệu giả lập**, không phải danh sách nhân sự VNG.

**Đăng nhập:** mở [Đăng nhập](https://vng-support.vercel.app/login), nhập ID rồi bấm **Đăng nhập**; tài khoản nhân viên không yêu cầu mật khẩu hoặc OTP. Tài khoản IT cần thêm **mã bí mật quản trị** (`ADMIN_LOGIN_SECRET`, chỉ có trong cấu hình máy chủ, không nằm trong repo); ô nhập mã xuất hiện sau khi bấm Đăng nhập. IT mở màn hình cấp ID; tài khoản nhân viên mở màn hình gửi hỗ trợ và tự điền ID từ phiên.

### Tài khoản IT

| ID | Vai trò | Màn hình sau khi đăng nhập |
| --- | --- | --- |
| `itnvgl` | IT — quản lý cấp ID (`identity-admin`) | Cấp ID nhân viên (`/identity/review`) |

### 40 tài khoản nhân viên

Manifest hiện phân bố theo **đúng 9 lựa chọn phòng ban của form gửi yêu cầu** (Công nghệ thông tin, Kỹ thuật, Sản phẩm, Kinh doanh, Marketing, Tài chính, Nhân sự, Vận hành, Khác), giữ các scope khác nhau: 29 scope routine, 9 cần thẩm quyền, 2 thuộc bảo mật. Phòng ban là đơn vị công tác giả lập, khác với vị trí công việc; có thể có nhân viên kỹ thuật hỗ trợ Marketing/Kinh doanh. Phòng ban không tự cấp quyền. Đã migration trực tiếp **40/40 ID trên MongoDB Production `vng_main` ngày 17/10/2026**: chỉ bổ sung phòng ban, giữ nguyên mọi trường tài khoản còn lại và toàn bộ phiên bản profile (đối chiếu hash trước/sau); ghi 40 audit. Chạy lại xác nhận 40 bản ghi không đổi, không thêm audit. Phiên đăng nhập Production đã kiểm tra một ID đại diện cho mỗi lựa chọn phòng ban; quyền scope và chặn quyền IT vẫn đúng. [Quy trình migration](RUNBOOK.md#bổ-sung-phòng-ban-cho-40-id-hiện-có).

Phân bố: Công nghệ thông tin **9**, Kỹ thuật **8**, Sản phẩm **5**, Kinh doanh **4**, Marketing **3**, Tài chính **3**, Nhân sự **3**, Vận hành **4**, Khác **1**. Phiên khách lấy ngẫu nhiên từ cùng danh mục 9 lựa chọn này.

**Phiên khách:** chọn “Đăng nhập không cần tài khoản” sẽ nhận ngẫu nhiên một phòng ban giả lập và thấy ngay tên phòng ban trên form; không có ô chọn phòng ban/ID. Tải lại hoặc gửi tiếp trong cùng tab giữ phòng ban; chọn lại nút đăng nhập khách ở trang đầu sẽ nhận phòng ban khác. Nếu trình duyệt chặn sessionStorage, thông tin chỉ giữ trong bộ nhớ trang và có thể đổi sau reload. Phòng ban demo được lưu cùng từng yêu cầu, không phải danh tính đã xác minh hoặc quyền nhân viên.

Tên gồm **24 tên 3 chữ, 12 tên 4 chữ và 4 tên 5 chữ**. ID được tạo bằng tên cuối không dấu + chữ cái đầu của các phần đứng trước. Danh sách dưới đây thay thế 40 ID cũ; dùng ID mới để đăng nhập.

Bộ ID và scope đã được kiểm tra trên Production ngày 15/10/2026 (bằng chứng lịch sử, không phải kiểm chứng thay đổi phòng ban mới): đăng nhập, phiên, phạm vi job, chặn đích/môi trường khác, chặn quyền quản lý ID và đăng xuất.

| ID | Họ tên giả lập | Vị trí công việc | Phòng ban | Môi trường | Phạm vi job |
| --- | --- | --- | --- | --- | --- |
| `binhpt` | Phạm Thiên Bình | Kỹ sư Frontend | Kỹ thuật | Sandbox | Sửa repository · `demo/binhpt` |
| `tuanna` | Nguyễn Anh Tuấn | Kỹ sư Backend | Kỹ thuật | Staging | Đọc repository · `demo/tuanna` |
| `khangtd` | Trần Đức Khang | Kỹ sư DevOps | Công nghệ thông tin | Sandbox | Tạo cloud · `demo/khangtd` |
| `namlh` | Lê Hải Nam | Kỹ sư độ tin cậy SRE | Công nghệ thông tin | Production | Đọc log · `demo/namlh` |
| `anvm` | Võ Minh An | Chuyên viên kiểm thử thủ công | Sản phẩm | Staging | Sửa task / dự án · `demo/anvm` |
| `longdb` | Đặng Bảo Long | Kỹ sư kiểm thử tự động | Kỹ thuật | Sandbox | Sửa repository · `demo/longdb` |
| `phucbt` | Bùi Thiên Phúc | Kỹ sư dữ liệu | Marketing | Staging | Đọc database · `demo/phucbt` |
| `tridm` | Đỗ Minh Trí | Quản trị cơ sở dữ liệu | Công nghệ thông tin | Production | Sửa database · `demo/tridm` |
| `linhhn` | Hồ Ngọc Linh | Thiết kế UI UX | Marketing | Sandbox | Sửa task / dự án · `demo/linhhn` |
| `anhnm` | Ngô Mai Anh | Product Owner | Sản phẩm | Staging | Tạo task / dự án · `demo/anhnm` |
| `chaudb` | Dương Bảo Châu | Chuyên viên phân tích nghiệp vụ | Kinh doanh | Sandbox | Đọc task / dự án · `demo/chaudb` |
| `ngocvm` | Vũ Minh Ngọc | Chuyên viên phân tích bảo mật | Công nghệ thông tin | Production | Đọc log · `demo/ngocvm` |
| `vypk` | Phan Khánh Vy | Nhân viên hỗ trợ IT | Công nghệ thông tin | Sandbox | Đọc cấu hình · `demo/vypk` |
| `huymb` | Mai Bảo Huy | Trưởng nhóm Helpdesk | Công nghệ thông tin | Staging | Sửa task / dự án · `demo/huymb` |
| `quancn` | Cao Nhật Quân | Kỹ sư mạng | Công nghệ thông tin | Sandbox | Sửa cấu hình · `demo/quancn` |
| `datlm` | Lý Minh Đạt | Quản trị cấu hình mạng | Công nghệ thông tin | Production | Điều chỉnh cấu hình · `demo/datlm` |
| `baotg` | Tạ Gia Bảo | Kỹ sư Android | Kỹ thuật | Staging | Sửa repository · `demo/baotg` |
| `thaodp` | Đinh Phương Thảo | Kỹ sư iOS | Kỹ thuật | Sandbox | Sửa repository · `demo/thaodp` |
| `tamcm` | Chu Minh Tâm | Kỹ sư ứng dụng web | Marketing | Staging | Đọc repository · `demo/tamcm` |
| `dungha` | Hà Anh Dũng | Điều phối phát hành | Vận hành | Production | Tạo repository · `demo/dungha` |
| `diepln` | Lâm Ngọc Diệp | Nhà khoa học dữ liệu | Tài chính | Sandbox | Đọc database · `demo/diepln` |
| `sontt` | Tô Thanh Sơn | Kỹ sư Machine Learning | Kỹ thuật | Staging | Tạo cloud · `demo/sontt` |
| `nguyentk` | Trịnh Khánh Nguyên | Kỹ sư MLOps | Kỹ thuật | Sandbox | Sửa cloud · `demo/nguyentk` |
| `hanhnm` | Nguyễn Minh Hạnh | Chuyên viên rà soát AI | Sản phẩm | Production | Phê duyệt task / dự án · `demo/hanhnm` |
| `hantng` | Trần Ngọc Gia Hân | Chuyên viên tài liệu kỹ thuật | Kinh doanh | Staging | Sửa task / dự án · `demo/hantng` |
| `khoilam` | Lê Anh Minh Khôi | Kỹ sư tích hợp hệ thống | Kinh doanh | Sandbox | Sửa repository · `demo/khoilam` |
| `nganpnb` | Phạm Ngọc Bảo Ngân | Chuyên viên phân tích vận hành | Vận hành | Staging | Đọc log · `demo/nganpnb` |
| `chauvnm` | Võ Ngọc Minh Châu | Chuyên viên phân tích tài chính | Tài chính | Production | Đọc database · `demo/chauvnm` |
| `uyendtp` | Đặng Thanh Phương Uyên | Chuyên viên hệ thống nhân sự | Nhân sự | Sandbox | Đọc task / dự án · `demo/uyendtp` |
| `vinhbdq` | Bùi Đức Quang Vinh | Điều phối tài sản IT | Vận hành | Staging | Tạo task / dự án · `demo/vinhbdq` |
| `hadnt` | Đỗ Ngọc Thanh Hà | Chuyên viên mua sắm thiết bị | Vận hành | Sandbox | Sửa task / dự án · `demo/hadnt` |
| `minhhmn` | Hồ Minh Nhật Minh | Điều phối sự cố | Công nghệ thông tin | Production | Sửa task / dự án · `demo/minhhmn` |
| `lamndp` | Ngô Đức Phúc Lâm | Kỹ sư dữ liệu kiểm thử | Nhân sự | Staging | Tạo database · `demo/lamndp` |
| `quyendnt` | Dương Ngọc Tú Quyên | Chuyên viên kiểm thử accessibility | Sản phẩm | Sandbox | Đọc task / dự án · `demo/quyendnt` |
| `hieuvdm` | Vũ Đức Minh Hiếu | Kỹ sư kiểm thử hiệu năng | Kỹ thuật | Staging | Đọc log · `demo/hieuvdm` |
| `trucpht` | Phan Hoài Thanh Trúc | Chuyên viên tuân thủ | Nhân sự | Staging | Đọc task / dự án · `demo/trucpht` |
| `thanhmthd` | Mai Trần Hoàng Đức Thành | Nhân viên sao lưu dữ liệu | Khác | Sandbox | Xuất dữ liệu database · `demo/thanhmthd` |
| `nhungcnth` | Cao Nguyễn Thị Hồng Nhung | Chuyên viên quản lý secrets | Sản phẩm | Staging | Đọc secrets · `demo/nhungcnth` |
| `kietltmq` | Lý Trần Minh Quang Kiệt | Chuyên viên quản lý khóa mã hóa | Kinh doanh | Sandbox | Luân chuyển khóa mã hóa · `demo/kietltmq` |
| `trangtlnd` | Tạ Lê Ngọc Diệu Trang | Chuyên viên kiểm toán hệ thống | Tài chính | Staging | Đọc log · `demo/trangtlnd` |

Mỗi ID có profile riêng và chỉ đúng đích `demo/<id>`. Phạm vi job vẫn phải qua policy: **29** trường hợp ít rủi ro được phép trong phạm vi; **9** trường hợp cần thẩm quyền riêng; **2** trường hợp secrets/khóa mã hóa bị chặn do rủi ro bảo mật. Nhãn môi trường Production dùng để thử chính sách; app không thực thi IAM, cloud hoặc database bên ngoài. Các tài khoản nhân viên không có role `identity-admin`.

[Manifest JSON của 40 ID](data/demo-identities.json) · [Hướng dẫn nhập có kiểm soát](RUNBOOK.md#bộ-40-id-demo). Người chưa có ID vẫn dùng được [chế độ khách](https://vng-support.vercel.app/guest).

## Chức năng

### Dành cho người gửi

- **Gửi linh hoạt:** mô tả tự do, chọn danh mục hoặc sử dụng không cần tài khoản.
- **Hướng dẫn theo tình huống:** máy tính, máy in, VPN, phần mềm và các vấn đề hỗ trợ thông thường.
- **Hỏi đáp có nguồn:** giải thích khái niệm và hướng dẫn dựa trên kho tri thức; hiển thị nguồn tham khảo khi có.
- **Làm rõ yêu cầu:** hỏi thông tin còn thiếu, phân biệt các thao tác dễ nhầm như restart và khôi phục cài đặt gốc.
- **Hội thoại tiếp nối:** hỏi thêm về một bước, báo đã giải quyết hoặc yêu cầu gặp nhân viên.
- **Theo dõi:** trạng thái dễ hiểu, tiến trình xử lý và lịch sử hướng dẫn được giữ khi chuyển hỗ trợ.
- **Trải nghiệm desktop/mobile:** điều hướng bàn phím, trạng thái chờ, giữ nội dung khi lỗi, URL/QR và hỗ trợ giảm chuyển động.

Màn hình người gửi tập trung vào vấn đề và bước tiếp theo. Sentiment, rule, evidence kỹ thuật, kiểm tra an toàn nội bộ, expected result và giải thích audit được trình bày trong không gian nhân viên hỗ trợ.

### Dành cho nhân viên hỗ trợ

- Hàng đợi có tìm kiếm, phân trang, bộ lọc trạng thái, nhóm tiếp nhận và mã nhân viên.
- Hồ sơ gồm nội dung gốc, dữ kiện, thông tin còn thiếu, lý do chuyển tiếp và hướng dẫn đã gửi.
- Phân tích cảm xúc khi tiếp nhận và trong phản hồi được lưu để tham khảo; hồ sơ cũ không có dữ liệu sẽ ghi rõ chưa lưu.
- Audit chi tiết ghi actor, thời gian, chuyển trạng thái, rule, evidence và phiên bản policy.
- Hỏi bổ sung, duyệt, từ chối, dừng hoặc ghi nhận hoàn tất trong giới hạn workflow; server kiểm tra version để tránh ghi đè giữa các tab.
- Gợi ý tri thức được đưa vào hàng chờ rà soát, không tự xuất bản thành nguồn trả lời.

### ID nhân viên và trình diễn

- Đăng nhập bằng ID đã cấp còn hiệu lực, không yêu cầu mật khẩu trong chế độ demo.
- Gửi và theo dõi đơn cấp ID; job/profile có phiên bản và phạm vi quyền cụ thể.
- IT được gán vai trò có thể duyệt đơn và xử lý trùng ID.
- Sổ quyền/quota DEMO-SANDBOX minh họa quy trình xin và duyệt quyền; không cấp tài nguyên thật.
- Verify hỗ trợ các bộ tình huống, input mới, đọc lại hồ sơ và đối chiếu audit. Kết quả mô phỏng được phân biệt với lời gọi AI thật.

## Workflow hỗ trợ

Các sơ đồ dưới đây được dựng từ Mermaid thành SVG để giữ đầy đủ dấu tiếng Việt và nhãn nhiều dòng trên GitHub. Bấm vào sơ đồ để mở bản đầy đủ; nguồn Mermaid được liên kết ngay bên dưới mỗi sơ đồ.

### 1. Tiếp nhận, xem trước và lưu yêu cầu

[![Workflow tiếp nhận: nhập vấn đề, áp policy, xem trước, xác nhận và lưu hồ sơ](docs/diagrams/support-intake.svg)](docs/diagrams/support-intake.svg)

[Nguồn Mermaid](docs/diagrams/support-intake.mmd). Xem trước chỉ lưu kết quả tạm có hạn dùng. Khi xác nhận, server đối chiếu fingerprint, thời hạn và phiên bản policy; preview không còn phù hợp phải được phân tích lại trước khi lưu ticket.

### 2. Hỏi tiếp, phản hồi và bàn giao nhân viên

[![Workflow tiếp nối: hỏi bổ sung, xác nhận kết quả, chuyển người và cập nhật hồ sơ](docs/diagrams/support-followup.svg)](docs/diagrams/support-followup.svg)

[Nguồn Mermaid](docs/diagrams/support-followup.mmd). Lượt hỏi mới vẫn đi qua kiểm tra policy. Giải thích một bước và phản hồi cảm xúc không tự xác nhận đã giải quyết. Nhân viên có thể hỏi bổ sung, duyệt, từ chối, dừng hoặc ghi nhận hoàn tất theo trạng thái được phép; duyệt yêu cầu không bắt buộc nhập lý do, các quyết định khác vẫn cần lý do và mọi thao tác phải đúng version. Với đơn đang chờ nhân viên hoặc chờ bổ sung, **Duyệt yêu cầu** luôn khả dụng dù còn thiếu dữ kiện hay có cảnh báo policy. Bấm duyệt chuyển hồ sơ sang **Nhân viên đã duyệt** và ghi audit; không thay đánh giá policy hoặc thực thi thao tác hạ tầng. Hoàn tất và điều chỉnh sang đã duyệt vẫn kiểm tra điều kiện riêng. [Hợp đồng duyệt thủ công](docs/HUMAN-REVIEW-APPROVAL.md).

### 3. AI, bằng chứng và quyết định an toàn

[![Workflow phân tích: kiểm tra input, định tuyến server hoặc LLM, kiểm chứng bằng chứng và áp policy](docs/diagrams/ai-policy.svg)](docs/diagrams/ai-policy.svg)

[Nguồn Mermaid](docs/diagrams/ai-policy.mmd). Schema hoặc evidence sai không tạo ra phê duyệt. Dự phòng chỉ được dùng khi server tự xác định đủ căn cứ an toàn; không dùng fallback để vượt policy. [Workflow tạo câu trả lời, retrieval và cache](docs/ARCHITECTURE.md#câu-trả-lời-và-độ-trễ).

Model hỗ trợ hiểu ngôn ngữ và soạn câu trả lời; **server quyết định policy, quyền và giới hạn an toàn**. Cảm xúc không cấp quyền, thay đổi ưu tiên hoặc tự xác nhận đã giải quyết. Khi AI không sẵn sàng, app chỉ dùng hướng dẫn dự phòng đã được duyệt cho tình huống đủ căn cứ; trường hợp còn lại hỏi rõ hoặc chuyển hỗ trợ.

Retrieval dùng BM25 và kho tri thức có nguồn/revision. Hướng dẫn server đã đủ đáp ứng câu hỏi được tái sử dụng để tránh lượt diễn đạt AI dư thừa. Cache câu trả lời hợp lệ gắn phiên bản; preview có hạn sử dụng. Không bỏ kiểm tra an toàn để giảm thời gian phản hồi.

## Chạy local

Yêu cầu Node.js **22.13+** và npm. Chạy tại thư mục gốc của repo:

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Chỉ sao chép file mẫu khi chưa có `.env.local`; không ghi đè cấu hình đang dùng. Mở `http://localhost:3000`. Mặc định mẫu dùng AI mock và bộ nhớ demo, không cần key thật.

| Cấu hình | Mục đích |
| --- | --- |
| `AI_PROVIDER`, `AI_MODEL` | Chọn mock hoặc OpenAI và model; mẫu model là `gpt-6-luna`. |
| `OPENAI_API_KEY` | Key riêng khi dùng OpenAI; chỉ lưu trong môi trường bảo mật. |
| `MONGODB_URI`, `MONGODB_DB` | Lưu hồ sơ Support, tri thức và dữ liệu ứng dụng. |
| `IDENTITY_MONGODB_URI`, `IDENTITY_MONGODB_DB` | Lưu identity; có thể dùng cùng cluster/database `vng_main` với collection riêng. Identity cần MongoDB hỗ trợ transaction. |
| `SUPPORT_ACCESS_MODE` | `public-demo` cho bản trình diễn; bản production build từ chối giá trị khác. |
| `ADMIN_LOGIN_SECRET` | Mã bí mật cho tài khoản `identity-admin`, tối thiểu 16 ký tự ngẫu nhiên. Thiếu hoặc quá ngắn: không ai đăng nhập quản trị được. Đổi giá trị sẽ kết thúc mọi phiên quản trị. |
| `AI_DEMO_DAILY_LIMIT`, `AI_EMPLOYEE_DAILY_LIMIT`, `AI_REVIEWER_DAILY_LIMIT` | Số lượt gọi model tối đa mỗi ngày (UTC) cho khách/dữ liệu mẫu (mặc định 300), nhân viên (500), hỗ trợ đã đăng nhập (500). `0` tắt gọi model; giá trị sai cũng coi là 0. |
| `AI_CLIENT_DAILY_LIMIT` | Trần mỗi địa chỉ mạng mỗi ngày cho khách và nhân viên (mặc định 100). |

Không commit `.env.local`, credentials hoặc dữ liệu người dùng. [Chi tiết cấu hình, bootstrap và bảo trì](RUNBOOK.md).

## Cấu trúc repo

| Thư mục | Nội dung |
| --- | --- |
| `src/app` | Trang Next.js và API routes. |
| `src/components` | Giao diện người gửi, hỗ trợ và identity. |
| `src/domain` | Kiểu dữ liệu, policy, validation, tri thức và quy tắc nghiệp vụ. |
| `src/services` | Tiếp nhận, hội thoại, review và identity. |
| `src/lib` | Model, MongoDB, retrieval, cache và các adapter. |
| `tests` | Unit, integration và kiểm thử giao diện desktop/mobile. |
| `scripts` | Kiểm tra, đo đạc và công cụ vận hành có opt-in. |
| `docs` | Tài liệu sử dụng, kiến trúc, dữ liệu và các quyết định còn áp dụng. |
| `mlai26_new/data` | Dataset và policy lịch sử để hồi quy; không phải ứng dụng thứ hai. |

```powershell
npm run check:docs
npm run lint
npm run typecheck
npm test
npm run build
```

Hướng dẫn E2E, dịch vụ thật, đối chiếu SHA triển khai và kiểm tra dependency nằm trong [RUNBOOK](RUNBOOK.md). Prompt bàn giao và báo cáo triển khai đã hết vai trò được giữ trong lịch sử Git.

## Dữ liệu mẫu và quyền truy cập

Máy chủ chọn phạm vi dữ liệu chỉ theo phiên đăng nhập; không có tham số, header hay cờ nào từ trình duyệt mở được dữ liệu đã lưu.

| Người dùng | Thấy và thay đổi được |
| --- | --- |
| Chưa đăng nhập, hoặc phiên khách | Chỉ vùng dữ liệu mẫu riêng của trình duyệt (cookie `vng_demo`, xóa sau 24 giờ không dùng): vài hồ sơ mẫu và hồ sơ tự gửi. Nhân viên hỗ trợ thật không thấy các hồ sơ này. Ai có liên kết đầy đủ của một hồ sơ mẫu thì mở và thao tác được hồ sơ đó. |
| Nhân viên đăng nhập bằng ID | Gửi hồ sơ thật dưới ID của mình; mở hồ sơ do ID đó gửi bằng liên kết đầy đủ. Không xem hàng đợi, danh bạ hay màn hình quản trị. |
| `identity-admin` đăng nhập kèm mã bí mật | Hàng đợi, nhật ký, số liệu, duyệt, nhắn tin, sự cố, kiểm thử và cấp ID trên dữ liệu đã lưu. |

**Giới hạn còn lại:** ID nhân viên trong README là công khai và không có mật khẩu. Người biết một ID có thể đăng nhập thành nhân viên đó: gửi hồ sơ thật dưới tên đó, mở hồ sơ của họ nếu có mã đầy đủ, xem tên, phòng ban, phạm vi job, sổ quyền demo và gửi đơn xin quyền demo. Chỉ dùng dữ liệu giả lập.

## Phạm vi phiên bản hiện tại

Bản public được giữ mở để quay video và trình diễn nhanh. Đăng nhập nhân viên chỉ bằng ID là lựa chọn cho demo, không xác minh danh tính như SSO. Handoff hiện được ghi nhận trong app; tích hợp thông báo, ITSM/IAM và xử lý tài nguyên thật cần cấu hình riêng trước khi dùng với dữ liệu doanh nghiệp.

[Hướng dẫn sử dụng](docs/USAGE.md) · [Bản đồ kiến trúc](docs/ARCHITECTURE.md) · [Riêng tư](docs/PRIVACY-INVENTORY.md) · [Tài liệu kỹ thuật](docs/README.md)

[Mẫu VPN từ Luna thật](docs/LUNA-VPN-SAMPLES.md) · [Chuyển người dựa trên tương tác](docs/INTERACTION-HANDOFF.md).

[**test cache system** — 42 câu kiểm thử cache trong Admin](docs/TEST-CACHE-SYSTEM.md).
