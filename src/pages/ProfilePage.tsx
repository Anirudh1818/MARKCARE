import React from "react";
import { DoctorProfileView } from "../components/DoctorProfileView";
import { PatientProfileView } from "../components/PatientProfileView";
import { useAuth } from "../lib/authStore";

/**
 * Hard role-guarded dispatcher for `#/profile`:
 * - Doctor -> DoctorProfileView (ZERO patient biometrics, 911 coverage, or nutrition forms)
 * - Guest or Patient -> PatientProfileView
 */
export const ProfilePage: React.FC = () => {
  const { user } = useAuth();

  if (user?.role === "doctor") {
    return <DoctorProfileView />;
  }

  return <PatientProfileView />;
};
