import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { Button, Spinner } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { BusinessHoursFields } from "@/features/business/hours/BusinessHoursFields";
import {
  buildWorkingHoursPayload,
  createDefaultHoursState,
  parseWorkingHours,
  type HoursState,
  type WorkingHours,
} from "@/features/business/hours/hours";
import { api, errorMessage } from "@/lib/api";

interface OwnerHoursResponse {
  has_hours: boolean;
  working_hours: WorkingHours | null;
  hours_summary: string;
}

export default function MeBusinessHoursPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const [hours, setHours] = useState<HoursState>(createDefaultHoursState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    api<OwnerHoursResponse>(`/me/businesses/${id}/hours`)
      .then((data) => {
        if (!cancelled) setHours(parseWorkingHours(data.working_hours));
      })
      .catch((requestError) => {
        if (!cancelled) setError(errorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function save() {
    if (!id) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/me/businesses/${id}/hours`, {
        method: "PUT",
        body: JSON.stringify(buildWorkingHoursPayload(hours)),
      });
      toast("ساعات کاری ذخیره شد.");
      navigate("/me/businesses");
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-lg space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-black text-slate-900">ساعات کاری</h1>
          <p className="mt-1 text-xs text-slate-500">
            روزها و ساعت‌های باز بودن کسب‌وکار را تنظیم کنید.
          </p>
        </div>
        <Link to="/me/businesses" className="text-xs text-brand-600">
          بازگشت
        </Link>
      </header>

      {loading ? (
        <div className="flex justify-center py-16 text-brand-600">
          <Spinner />
        </div>
      ) : (
        <>
          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}
          <BusinessHoursFields value={hours} onChange={setHours} />
          <Button className="w-full" loading={saving} onClick={() => void save()}>
            ذخیره ساعت کاری
          </Button>
        </>
      )}
    </section>
  );
}
