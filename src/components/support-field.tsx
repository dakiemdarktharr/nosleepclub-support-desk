"use client";
import { useT } from "@/lib/i18n";
import { fieldOptions, labelForField } from "@/domain/catalog";
import { optionName } from "@/domain/presentation";
import { hintFor } from "@/domain/questions";
import { Input } from "./ui";
export function SupportField({
  field,
  value,
  onChange,
}: {
  field: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const name = field === "verifiedApproval" ? "approvalReference" : field;
  return (
    <label>
      {t(labelForField(name))}
      {fieldOptions[name] ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{t("Tôi không biết / chưa cung cấp")}</option>
          {fieldOptions[name].map((option) => (
            <option key={option} value={option}>
              {t(optionName(option))}
            </option>
          ))}
        </select>
      ) : (
        <Input
          value={value}
          maxLength={300}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <span className="field-hint">{t(hintFor(field))}</span>
    </label>
  );
}
