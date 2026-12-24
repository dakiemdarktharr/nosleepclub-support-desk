"use client";
import { useT } from "@/lib/i18n";
import { fieldOptions } from "@/domain/catalog";
import { optionName } from "@/domain/presentation";

export function EmployeeIdentityFields({
  fields,
  onChange,
  lockedId,
}: {
  fields: Record<string, string>;
  onChange: (fields: Record<string, string>) => void;
  lockedId?: string;
}) {
  const t = useT();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label>{t("Phòng ban ")}<span aria-hidden="true">*</span>
        <select
          aria-label={t("Phòng ban")}
          data-guide="sender-department"
          aria-required="true"
          required
          value={fields.department ?? ""}
          onChange={(event) =>
            onChange({ ...fields, department: event.target.value })
          }
        >
          <option value="">{t("Chọn phòng ban")}</option>
          {fieldOptions.department.map((department) => (
            <option key={department} value={department}>
              {t(optionName(department))}
            </option>
          ))}
        </select>
        <span className="field-hint">{t("Bắt buộc trước khi gửi yêu cầu.")}</span>
      </label>
      <label>{t("Mã nhân viên ")}<span aria-hidden="true">*</span>
        <input
          aria-label={t("Mã nhân viên")}
          type="text"
          maxLength={32}
          pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,31}"
          autoCapitalize="none"
          autoComplete="off"
          aria-required="true"
          required
          value={fields.employeeId ?? ""}
          readOnly={!!lockedId}
          onChange={(event) =>
            onChange({ ...fields, employeeId: event.target.value })
          }
        />
        <span className="field-hint">{t(lockedId ? "ID từ phiên hiện tại; đăng xuất để đổi ID." : "Mã tự khai báo cho demo, chưa xác minh danh tính.")}</span>
      </label>
    </div>
  );
}
