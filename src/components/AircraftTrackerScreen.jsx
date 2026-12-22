import MaintenanceOnboarding, { EngineReadings } from "./MaintenanceOnboarding";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabaseClient";
import "../App.css";

const callback = new URLSearchParams(location.hash.slice(1))
const recovery = callback.get("type")==="recovery" || new URLSearchParams(location.search).has("reset")
const failedLink = callback.has("error") || new URLSearchParams(location.search).has("error")
export default function AircraftTrackerScreen(){
  useEffect(()=>{
    const old=document.title
    document.title="SkySensei Maintenance"
    return ()=>{document.title=old}
  },[])
  if(recovery || failedLink) return <Recovery/>
  return <Tracker/>
}
function Tracker() {
  const [repeat,confirmPassword]=useState("")
  const [help,setHelp]=useState(false)
  const [visible,show]=useState(false)
  async function requestMail(resend=false){
    const email=authEmail.trim().toLowerCase()
    if(!/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)) return N("Enter your account email first.")
    B(true);N("")
    try {
      const {error}=resend ? await supabase.auth.resend({type:"signup",email})
        : await supabase.auth.resetPasswordForEmail(email,{redirectTo:"https://maintenance.skysensei.ai/?reset=1"})
      N(error?.status===429?"Too many requests. Wait a few minutes and try again.":error?"Unable to request email. Try again shortly.":resend?"If confirmation is pending, check your inbox and spam folder.":"If eligible, check your inbox and spam folder. Use only the newest reset link.")
    }catch{N("Connection failed. Please retry.")}finally{B(false)}
  }
  const [aircraft, setAircraft] = useState([]);
  const [consoleRows,setConsoleRows]=useState(null);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [company, setCompany] = useState(null);
  const [selectedAircraft, setSelectedAircraft] = useState(null);
  const [discrepancies, setDiscrepancies] = useState([]);
  const [maintenanceEvents, setMaintenanceEvents] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [showDiscrepancyForm, setShowDiscrepancyForm] = useState(false);
  const [showMaintenanceForm, setShowMaintenanceForm] = useState(false);
  const [aircraftMode, setAircraftMode] = useState(null);
  const showAircraftForm = aircraftMode?.kind === "add";
  const editingAircraftId = aircraftMode?.kind === "edit" ? aircraftMode.id : null;
  const [flightLogs, setFlightLogs] = useState([]);
  const [showFlightForm, setShowFlightForm] = useState(false);
  const [savingFlight, setSavingFlight] = useState(false);
  const [selectedFlightLog, setSelectedFlightLog] = useState(null);
  const [editingFlightId, setEditingFlightId] = useState(null);
  const [showFlightDetails, setShowFlightDetails] = useState(false);
  const [addFlightDiscrepancy, setAddFlightDiscrepancy] = useState(false);
  const [aircraftToDelete, setAircraftToDelete] = useState("");
  const [fleetStatusMap, setFleetStatusMap] = useState({});
  const [completionId, setCompletionId] = useState(null);
  const [activeView, setActiveView] = useState("fleet");
  const [selectedMaintenanceAircraft, setSelectedMaintenanceAircraft] =
    useState(null);

  const [flightDiscrepancyForm, setFlightDiscrepancyForm] = useState({
    title: "",
    description: "",
    category: "other",
    severity: "yellow",
    is_grounding: false,
  });

  const [flightForm, setFlightForm] = useState({
    pilot: "",
    copilot: "",
    flight_date: "",
    departure: "",
    destination: "",
    hobbs_out: "",
    hobbs_in: "",
    tach_out: "",
    tach_in: "",
    flight_time: "",
    landings: "",
    notes: "",
  });

  const [form, setForm] = useState({
    tail_number: "",
    make: "",
    model: "",
    serial_number: "",
    current_tach: "",
    total_time: "",
    flightaware_url: "",
  });

  const [discrepancyForm, setDiscrepancyForm] = useState({
    title: "",
    description: "",
    category: "other",
    severity: "yellow",
    is_grounding: false,
    flight_log_id: null,
  });

  const [maintenanceForm, setMaintenanceForm] = useState({
    item_name: "",
    category: "maintenance",
    component: "airframe",
    item_type: "inspection",
    interval_type: "hours",
    last_completed_date: "",
    last_completed_tach: "",
    interval_hours: "",
    interval_months: "",
    due_tach: "",
    due_date: "",
    warning_percent: "5",
    notes: "",
  });



  const [editAircraftForm, setEditAircraftForm] = useState({
    tail_number: "",
    make: "",
    model: "",
    serial_number: "",
    current_tach: "",
    total_time: "",
    flightaware_url: "",
  });

  const [kind, K] = useState("fleet"),
    [signup, S] = useState(false),
    [notice, N] = useState(""),
    [busy, B] = useState(false);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (session && session.user.id !== next?.user?.id)
        window.location.reload();
    });
    return () => subscription.unsubscribe();
  }, [session]);
  useEffect(() => {
    if (!profile) return;
    let live = true;
    async function check() {
      const { data, error } = await supabase
        .from("profiles")
        .select("company_id,role,companies(id)")
        .eq("id", profile.id)
        .maybeSingle();
      if (
        live &&
        !error &&
        (!data?.companies?.id || data?.role !== profile.role || data?.company_id !== profile.company_id)
      )
        window.location.reload();
    }
    const timer = setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [profile]);
  async function loadSession() {
    const {
      data: { session: current },
    } = await supabase.auth.getSession();
    if (!current) return;
    const uid = current.user.id;
    const profileQuery = () =>
      supabase
        .from("profiles")
        .select("*, companies(*)")
        .eq("id", uid)
        .maybeSingle();
    let result = await profileQuery();
    if (!result.error && !result.data) {
      const operator = await supabase.rpc("platform_console");
      if (Array.isArray(operator.data)) {
        if ((await supabase.auth.getSession()).data.session?.user.id !== uid) return;
        setAuthPassword("");
        setConsoleRows(operator.data);
        setSession(current);
        return;
      }
      if(operator.error){
        N("Signed in, but the access check failed. Refresh and try again. Code: "+(operator.error.code||"connection"))
        return
      }
      const activation = await supabase.rpc("activate_tracker");
      if (!activation.error) result = await profileQuery();
    }
    const p = result.data;
    if (
      !p?.companies?.id ||
      p.company_id !== p.companies.id ||
      !current.user.email_confirmed_at
    ) {
      let reason = null;
      if (current.user.email_confirmed_at && p?.company_id && !result.error) {
        try {
          const response = await supabase.rpc("my_plan_issue");
          if (!response.error) reason = response.data;
        } catch { /* Keep generic denial when the status check fails. */ }
      }
      if ((await supabase.auth.getSession()).data.session?.user.id !== uid) return;
      show(false); setAuthPassword("");
      await supabase.auth.signOut({ scope: "local" });
      N(reason === "suspended" ? "Your subscription is currently suspended. Please contact support to restore access."
        : reason === "trial" ? "Your trial has ended. Please contact support to activate your subscription."
        : reason === "expired" ? "Your subscription has expired. Please contact support to renew it."
        : "Access unavailable. Verify your email or contact the administrator.");
      return;
    }
    if ((await supabase.auth.getSession()).data.session?.user.id !== uid)
      return;
    let category = null;
    try {
      const result = await supabase.rpc("my_workspace_type");
      if (!result.error) category = result.data;
    } catch { /* Use the existing dashboard if type lookup is unavailable. */ }
    if ((await supabase.auth.getSession()).data.session?.user.id !== uid) return;
    setCompany({...p.companies, workspaceType:category});
    setProfile(p);
    setSession(current);
    setAuthPassword("");
    loadAircraft(p.company_id, category === "Individual");
  }
  async function submitAccess(e) {
    e.preventDefault();
    B(true);
    N("");
    try {
      const credentials = {
        email: authEmail.trim().toLowerCase(),
        password: authPassword,
      };
      if (signup && repeat!==authPassword) return N("Passwords do not match.")
      if (signup) {
        const { data, error } = await supabase.auth.signUp({
          ...credentials,
          options: { data: { tracker_kind: kind } },
        });
        if (data?.session) await supabase.auth.signOut({ scope: "local" });
        setAuthPassword("");
        if (error) {
          N(
            "Registration unavailable. Check your invitation, account type and password or contact the administrator.",
          );
          return;
        }
        S(false);show(false);confirmPassword("");
        N("If eligible, check your inbox to verify your email. Then sign in.");
      } else {
        show(false); setAuthPassword("");
        const { error } = await supabase.auth.signInWithPassword(credentials);
        if (error)
          N("Sign-in failed. Check your email and password, or choose Forgot password.");
        else await loadSession();
      }
    } catch {
      N("Connection failed. Please retry.");
    } finally {
      B(false);
    }
  }
  async function loadFlightLogs(aircraftId) {
    if (!aircraftId) return;

    const { data, error } = await supabase
      .from("flight_logs")
      .select("*, aircraft_discrepancies(id, severity, is_grounding, status)")
      .eq("aircraft_id", aircraftId)
      .order("flight_date", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error loading flight logs:", error);
      return;
    }

    setFlightLogs(data || []);
  }

  async function signOut() {
    await supabase.auth.signOut({ scope: "local" });
    window.location.reload();
  }
  function isAdmin() {
    return profile?.role === "admin";
  }

  function isMaintenance() {
    return profile?.role === "maintenance";
  }

  function isPilot() {
    return profile?.role === "pilot";
  }

  function canAddDiscrepancy() {
    return isAdmin() || isMaintenance() || isPilot();
  }

  function canCloseDiscrepancy() {
    return isAdmin() || isMaintenance();
  }

  function canManageMaintenance() {
    return isAdmin() || isMaintenance();
  }

  function canUploadDocuments() {
    return isAdmin() || isMaintenance() || isPilot();
  }

  function openFlightDetails(flight) {
    setSelectedFlightLog(flight);
    setEditingFlightId(null);
    setShowFlightDetails(true);
  }

  function startEditFlight(flight) {
    setFlightForm({
      pilot: flight.pilot || "",
      copilot: flight.copilot || "",
      flight_date: flight.flight_date || "",
      departure: flight.departure || "",
      destination: flight.destination || "",
      hobbs_out: flight.hobbs_out || "",
      hobbs_in: flight.hobbs_in || "",
      tach_out: flight.tach_out || "",
      tach_in: flight.tach_in || "",
      flight_time: flight.flight_time || "",
      landings: flight.landings || "",
      notes: flight.notes || "",
    });

    setEditingFlightId(flight.id);
    setShowFlightDetails(false);
    setShowFlightForm(true);
  }

  function getFlightStatusColor(flight) {
    const linkedDiscrepancies =
      flight.aircraft_discrepancies?.filter((item) => item.status === "open") ||
      [];

    if (
      linkedDiscrepancies.some(
        (item) => item.is_grounding || item.severity === "red",
      )
    ) {
      return "red";
    }

    if (linkedDiscrepancies.length > 0) {
      return "yellow";
    }

    return "green";
  }

  function calculateDueTach(lastCompletedTach, intervalHours) {
    if (!lastCompletedTach || !intervalHours) return "";

    return Number(lastCompletedTach) + Number(intervalHours);
  }

  function calculateDueDate(lastCompletedDate, intervalMonths) {
    if (!lastCompletedDate || !intervalMonths) return "";

    const d = new Date(lastCompletedDate);
    d.setMonth(d.getMonth() + Number(intervalMonths));

    return d.toISOString().slice(0, 10);
  }

  async function loadAircraft(companyId, land = false) {
    const ticket = Symbol();
    requests.current.aircraft = ticket;
    const { data, error } = await supabase
      .from("aircraft")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });

    if (error) {
      alert(error.message);
      return;
    }

    if (ticket !== requests.current.aircraft) return;
    setAircraft(data || []);
    if (land && data?.length === 1) {
      setActiveView("fleet");
      openAircraftDashboard(data[0]);
    }
    loadFleetStatuses(data || []);
  }

  const [setupTarget, setSetupTarget] = useState(null);
  const [checks, setChecks] = useState({});
  const requests = useRef({});
  function startSetup(plane) {
    setSetupTarget(plane.id);
    setCompletionId(null);
    setActiveView("maintenance-detail");
    setDiscrepancies([]);
    setMaintenanceEvents([]);
    setSelectedAircraft(plane);
    loadDiscrepancies(plane.id);
    loadMaintenanceEvents(plane.id);
    loadDocuments(plane.id);
  }

  function summarize(plane, issues, events, available) {
    const gaps = [];
    if (!plane?.make || !plane?.model || !plane?.serial_number) gaps.push("make, model or serial number");
    if (!(Number(plane?.current_tach)>0)) gaps.push("current tach");
    if (!(Number(plane?.total_time)>0)) gaps.push("airframe total time");
    if (!plane?.maintenance_setup?.program || !plane?.maintenance_setup?.jurisdiction) gaps.push("inspection program or jurisdiction");
    if (!events.length) gaps.push("active maintenance schedule");
    if (events.some(e => e.history_status==="unknown" || (!e.due_date && !e.due_tach) || (e.due_date && !Number.isFinite(Date.parse(e.due_date))) || (e.due_tach!=null && !(Number(e.due_tach)>0)))) gaps.push("service history or due values");
    const {color,label,message}=recordStatus(issues,events,plane?.current_tach,available,new Date());
    const note = available && gaps.length ? "Setup details: "+gaps.join(", ")+ "." : "";
    return {color,label,message,note,unavailable:!available,incomplete:available && gaps.length>0};
  }

  async function loadFleetStatuses(list) {
    const ticket = Symbol();
    requests.current.fleet = ticket;
    setFleetStatusMap({});
    const entries = await Promise.all(list.map(async plane => {
      const [issues, events] = await Promise.all([
        supabase.from("aircraft_discrepancies").select("severity,is_grounding",{count:"exact"}).eq("aircraft_id",plane.id).eq("status","open"),
        supabase.from("aircraft_maintenance_events").select("*",{count:"exact"}).eq("aircraft_id",plane.id).eq("status","active")
      ]);
      const ok = [issues,events].every(r=>!r.error && r.data?.length===r.count);
      return [plane.id,summarize(plane,issues.data||[],events.data||[],ok)];
    }));
    if (requests.current.fleet===ticket) setFleetStatusMap(Object.fromEntries(entries));
  }

  async function loadDiscrepancies(aircraftId) {
    const ticket = Symbol();
    requests.current.issues = ticket;
    setChecks(old=>({...old,issues:null}));
    const { data, error, count } = await supabase
      .from("aircraft_discrepancies")
      .select("*",{count:"exact"})
      .eq("aircraft_id", aircraftId)
      .eq("status", "open")
      .order("reported_at", { ascending: false });

    if (requests.current.issues!==ticket) return;
    if (!error && data?.length===count) setChecks(old=>({...old,issues:aircraftId}));
    if (error) {
      alert(error.message);
      return;
    }

    setDiscrepancies(data || []);
  }

  async function loadMaintenanceEvents(aircraftId) {
    const ticket = Symbol();
    requests.current.events = ticket;
    setChecks(old=>({...old,events:null}));
    const { data, error, count } = await supabase
      .from("aircraft_maintenance_events")
      .select("*",{count:"exact"})
      .eq("aircraft_id", aircraftId)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (requests.current.events!==ticket) return;
    if (!error && data?.length===count) setChecks(old=>({...old,events:aircraftId}));
    if (error) {
      alert(error.message);
      return;
    }

    setMaintenanceEvents(data || []);
  }

  useEffect(() => {
    loadSession();
  }, []);

  async function loadDocuments(aircraftId) {
    const { data, error } = await supabase
      .from("aircraft_documents")
      .select("*")
      .eq("aircraft_id", aircraftId)
      .order("uploaded_at", { ascending: false });

    if (error) {
      alert(error.message);
      return;
    }

    setDocuments(data || []);
  }

  function openAircraftDashboard(plane) {
    setDiscrepancies([]);
    setMaintenanceEvents([]);
    setSelectedAircraft(plane);
    loadDiscrepancies(plane.id);
    loadMaintenanceEvents(plane.id);
    loadDocuments(plane.id);
    loadFlightLogs(plane.id);
  }

  function toggleAddAircraft() {
    if (showAircraftForm) {
      setAircraftMode(null);
      setForm({tail_number:"",make:"",model:"",serial_number:"",current_tach:"",total_time:"",flightaware_url:""});
      return;
    }
    if (!canLeaveAircraftEdit()) return;
    setAircraftMode({kind:"add"});
  }

  function canLeaveAircraftEdit() {
    return !editingAircraftId || aircraftMode.original === JSON.stringify(editAircraftForm)
      || window.confirm("Discard unsaved aircraft changes?");
  }

  function startEditAircraft(plane) {
    if (editingAircraftId === plane.id || !canLeaveAircraftEdit()) return;
    if (showAircraftForm && Object.values(form).some(Boolean) &&
        !window.confirm("Discard the new aircraft draft and edit " + plane.tail_number + "?")) return;
    if (showAircraftForm) toggleAddAircraft();
    const draft = {
      mode:plane.ss_config?.meterMode||"Tach",hobbs:plane.ss_config?.hobbs??"",
      priorHobbs:plane.ss_config?.hobbs??null,priorTach:plane.current_tach??null,
      rules:Object.fromEntries(Object.entries(plane.ss_config?.references||{}).map(([k,n])=>[k,n.rule||{}])),
      quick:Object.fromEntries(Object.entries(plane.ss_config?.references||{}).map(([k,n])=>[k,n.date])),
      ss_config: plane.ss_config?.confirmed?plane.ss_config:null, originalConfig: !!plane.ss_config?.confirmed,
      tail_number: plane.tail_number || "",
      make: plane.make || "",
      model: plane.model || "",
      serial_number: plane.serial_number || "",
      current_tach: plane.current_tach ?? "",
      total_time: plane.total_time ?? "",
      flightaware_url: plane.flightaware_url || "",
    };
    setEditAircraftForm(draft);
    setAircraftMode({kind:"edit",id:plane.id,original:JSON.stringify(draft)});
  }

  function cancelEditAircraft() {
    setAircraftMode(null);

    setEditAircraftForm({
      tail_number: "",
      make: "",
      model: "",
      serial_number: "",
      current_tach: "",
      total_time: "",
      flightaware_url: "",
    });
  }

  async function updateAircraft() {
    if (!ssCanSave(editAircraftForm)) return;
    if (!editingAircraftId) return;

    const { error } = await supabase
      .from("aircraft")
      .update({
        ...ssPayload(editAircraftForm),
        tail_number: editAircraftForm.tail_number.trim().toUpperCase(),
        make: editAircraftForm.make.trim(),
        model: editAircraftForm.model.trim(),
        serial_number: editAircraftForm.serial_number.trim().toUpperCase(),
        current_tach: meterMode(editAircraftForm)==="Hobbs"?editAircraftForm.priorTach:quickMeter(editAircraftForm.current_tach),
        total_time: quickMeter(editAircraftForm.total_time),
        flightaware_url: editAircraftForm.flightaware_url.trim(),
      })
      .eq("id", editingAircraftId);

    if (error) {
      alert(error.message);
      return;
    }

    cancelEditAircraft();
    loadAircraft(company.id);
  }

  const [adding,setAdding]=useState(false);
  async function addAircraft(form) {
    if(adding||!quickIdentity(form))return;
    if(aircraft.some(p=>p.tail_number?.trim().toUpperCase()===form.tail_number.trim().toUpperCase()))return alert("This aircraft is already listed. Use Edit instead.");
    if (!ssCanSave(form)) return;
    if (!company?.id) {
      alert("Company is still loading. Try again in a moment.");
      return;
    }

    setAdding(true);
    try {
    const payload={
      company_id: company.id,
      ...ssPayload(form),
        tail_number: form.tail_number.trim().toUpperCase(),
      make: form.make.trim(),
      model: form.model.trim(),
      serial_number: form.serial_number.trim().toUpperCase(),
      current_tach: meterMode(form)==="Hobbs"?null:quickMeter(form.current_tach),
      total_time: quickMeter(form.total_time),
      flightaware_url: form.flightaware_url.trim(),
    };
    const items=Object.keys(payload.ss_config.references).filter(k=>trackingToken(form,k)&&form.track?.[k]===trackingToken(form,k));
    const {data:created,error}=items.length
      ? await supabase.rpc("ss_create_tracked",{p:payload,items})
      : await supabase.from("aircraft").insert(payload).select("*").single();

    if (error) {
      alert(error.message);
      return;
    }

    setForm({
      tail_number: "",
      make: "",
      model: "",
      serial_number: "",
      current_tach: "",
      total_time: "",
      flightaware_url: "",
    });

    setAircraftMode(null);
    setAircraft(old=>[...old.filter(p=>p.id!==created.id),created]);
    setActiveView("fleet");
    openAircraftDashboard(created);
    window.scrollTo(0,0);
    loadAircraft(company.id);
    } catch { alert("Could not verify save. Refresh My Aircraft before retrying."); }
    finally {setAdding(false)}
  }

  async function deleteAircraft() {
    if (!aircraftToDelete) {
      alert("Select an aircraft to delete.");
      return;
    }

    const plane = aircraft.find((item) => item.id === aircraftToDelete);

    const confirmed = window.confirm(
      "Delete " +
        (plane?.tail_number || "this aircraft") +
        "?\n\nThis will permanently delete the aircraft and related records.",
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("aircraft")
      .delete()
      .eq("id", aircraftToDelete);

    if (error) {
      alert(error.message);
      return;
    }

    setAircraftToDelete("");
    loadAircraft(company.id);
  }

  async function addDiscrepancy() {
    if (!selectedAircraft || !company) return;

    const isRed =
      discrepancyForm.severity === "red" || discrepancyForm.is_grounding;

    const { error } = await supabase.from("aircraft_discrepancies").insert({
      company_id: company.id,
      aircraft_id: selectedAircraft.id,
      flight_log_id: discrepancyForm.flight_log_id || null,
      title: discrepancyForm.title.trim(),
      description: discrepancyForm.description.trim(),
      category: discrepancyForm.category,
      severity: isRed ? "red" : discrepancyForm.severity,
      is_grounding: discrepancyForm.is_grounding,
      status: "open",
    });

    if (error) {
      alert(error.message);
      return;
    }

    setDiscrepancyForm({
      title: "",
      description: "",
      category: "other",
      severity: "yellow",
      is_grounding: false,
      flight_log_id: null,
    });

    loadDiscrepancies(selectedAircraft.id);
    setShowDiscrepancyForm(false);
  }

  async function closeDiscrepancy(id) {
    const { error } = await supabase
      .from("aircraft_discrepancies")
      .update({
        status: "closed",
        resolved_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      alert(error.message);
      return;
    }

    loadDiscrepancies(selectedAircraft.id);
  }

  async function addMaintenanceEvent() {
    if (!selectedAircraft || !company) return;

    const cfg=ssSaved(selectedAircraft);
    if(cfg?.confirmed && (cfg.values.engines==="1" ? /^(left|right)_/.test(maintenanceForm.component) : ["engine","propeller"].includes(maintenanceForm.component))){
      alert("Select a component for this aircraft.");
      return;
    }
    const { error } = await supabase
      .from("aircraft_maintenance_events")
      .insert({
        company_id: company.id,
        aircraft_id: selectedAircraft.id,
        item_name: maintenanceForm.item_name.trim(),
        component: maintenanceForm.component,
        item_type: maintenanceForm.item_type,
        category: maintenanceForm.category,
        interval_type: maintenanceForm.interval_type,
        last_completed_date: maintenanceForm.last_completed_date || null,
        last_completed_tach: maintenanceForm.last_completed_tach
          ? Number(maintenanceForm.last_completed_tach)
          : null,
        interval_hours: maintenanceForm.interval_hours
          ? Number(maintenanceForm.interval_hours)
          : null,
        interval_months: maintenanceForm.interval_months
          ? Number(maintenanceForm.interval_months)
          : null,
        due_tach: maintenanceForm.due_tach
          ? Number(maintenanceForm.due_tach)
          : null,
        due_date: maintenanceForm.due_date || null,
        warning_percent: Number(maintenanceForm.warning_percent || 5),
        notes: maintenanceForm.notes.trim(),
        status: "active",
      });

    if (error) {
      alert(error.message);
      return;
    }

    setMaintenanceForm({
      item_name: "",
      category: "maintenance",
      interval_type: "hours",
      last_completed_date: "",
      last_completed_tach: "",
      interval_hours: "",
      interval_months: "",
      due_tach: "",
      due_date: "",
      warning_percent: "5",
      notes: "",
    });

    loadMaintenanceEvents(selectedAircraft.id);
    setShowMaintenanceForm(false);
  }

  function getMaintenanceStatus(item, plane=selectedAircraft) {
    const currentTach = plane?.current_tach==null?NaN:Number(plane.current_tach);

    if (item.due_tach && currentTach > Number(item.due_tach)) {
      return {
        color: "red",
        label: "Overdue",
        reason:
          "" +
          item.item_name +
          " overdue by " +
          (currentTach - Number(item.due_tach)).toFixed(1) +
          " hours",
      };
    }

    if (item.due_date) {
      const today = new Date();
      const dueDate = new Date(item.due_date + "T00:00:00");
      today.setHours(0, 0, 0, 0);
      dueDate.setHours(0, 0, 0, 0);

      if (today > dueDate) {
        return {
          color: "red",
          label: "Overdue",
          reason: "" + item.item_name + " overdue by date",
        };
      }

      const daysRemaining = Math.ceil(
        (dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (daysRemaining <= 30) {
        return {
          color: "yellow",
          label: "Upcoming",
          reason: "" + item.item_name + " due in " + daysRemaining + " days",
        };
      }
    }

    if (item.due_tach && item.interval_hours) {
      const hoursRemaining = Number(item.due_tach) - currentTach;
      const warningHours =
        Number(item.interval_hours) * (Number(item.warning_percent || 5) / 100);

      if (hoursRemaining <= warningHours) {
        return {
          color: "yellow",
          label: "Upcoming",
          reason:
            "" +
            item.item_name +
            " due in " +
            hoursRemaining.toFixed(1) +
            " hours",
        };
      }
    }

    if (item.history_status === "unknown")
      return {
        color: "yellow",
        label: "History needed",
        reason: item.item_name + ": incomplete service history",
      };
    return {
      color: "green",
      label: "Good",
      reason: "" + item.item_name + " is not due",
    };
  }

  const maintenanceDrivers = useMemo(() => {
    return maintenanceEvents
      .map((item) => ({
        ...item,
        computed: getMaintenanceStatus(item),
      }))
      .filter((item) => item.computed.color !== "green");
  }, [maintenanceEvents, selectedAircraft]);

  const aircraftStatus = summarize(selectedAircraft, discrepancies, maintenanceEvents,
    !!selectedAircraft && checks.events===selectedAircraft.id && checks.issues===selectedAircraft.id);

  async function uploadAircraftDocument(event) {
    const file = event.target.files?.[0];

    if (!file || !selectedAircraft || !company) return;

    try {
      setUploadingDocument(true);

      const fileExt = file.name.split(".").pop();
      const fileName =
        "" + selectedAircraft.tail_number + "_" + Date.now() + "." + fileExt;

      const filePath =
        "" + company.id + "/" + selectedAircraft.id + "/" + fileName;

      const { error: uploadError } = await supabase.storage
        .from("aircraft-documents")
        .upload(filePath, file);

      if (uploadError) {
        alert(uploadError.message);
        return;
      }

      const { error: dbError } = await supabase
        .from("aircraft_documents")
        .insert({
          company_id: company.id,
          aircraft_id: selectedAircraft.id,
          title: file.name,
          file_name: file.name,
          file_path: filePath,
          file_type: file.type,
          file_size: file.size,
          document_type: "general",
          related_type: "aircraft",
        });

      if (dbError) {
        alert(dbError.message);
        return;
      }

      loadDocuments(selectedAircraft.id);
    } finally {
      setUploadingDocument(false);
    }
  }

  function showDiscrepancyDetails(item) {
    alert(
      "" +
        (item.title || "Untitled Discrepancy") +
        "\n\n" +
        ("Category: " + item.category + "\n") +
        ("Severity: " + item.severity + "\n") +
        ("Grounding: " + (item.is_grounding ? "Yes" : "No") + "\n\n") +
        ("" + (item.description || "No description provided.")),
    );
  }

  function editDiscrepancy(item) {
    setDiscrepancyForm({
      title: item.title || "",
      description: item.description || "",
      category: item.category || "other",
      severity: item.severity || "yellow",
      is_grounding: item.is_grounding || false,
    });

    alert(
      "Discrepancy loaded into the form below. Edit it, then save as a new entry for now.",
    );
  }

  async function saveFlightLog() {
    if (!selectedAircraft?.id) {
      alert("No aircraft selected.");
      return;
    }

    if (!flightForm.flight_date) {
      alert("Flight date is required.");
      return;
    }

    setSavingFlight(true);

    const hobbsOut = flightForm.hobbs_out ? Number(flightForm.hobbs_out) : null;
    const hobbsIn = flightForm.hobbs_in ? Number(flightForm.hobbs_in) : null;
    const tachOut = flightForm.tach_out ? Number(flightForm.tach_out) : null;
    const tachIn = flightForm.tach_in ? Number(flightForm.tach_in) : null;

    const calculatedFlightTime =
      hobbsOut !== null && hobbsIn !== null
        ? hobbsIn - hobbsOut
        : tachOut !== null && tachIn !== null
          ? tachIn - tachOut
          : flightForm.flight_time
            ? Number(flightForm.flight_time)
            : null;

    const { data: newFlight, error } = await supabase
      .from("flight_logs")
      .insert([
        {
          aircraft_id: selectedAircraft.id,
          pilot: flightForm.pilot || null,
          copilot: flightForm.copilot?.trim()
            ? flightForm.copilot.trim()
            : null,
          flight_date: flightForm.flight_date,
          departure: flightForm.departure || null,
          destination: flightForm.destination || null,
          hobbs_out: hobbsOut,
          hobbs_in: hobbsIn,
          tach_out: tachOut,
          tach_in: tachIn,
          flight_time: calculatedFlightTime,
          landings: flightForm.landings ? Number(flightForm.landings) : 0,
          notes: flightForm.notes || null,
        },
      ])
      .select()
      .single();

    if (error) {
      setSavingFlight(false);
      alert(error.message);
      return;
    }

    if (addFlightDiscrepancy && flightDiscrepancyForm.title.trim()) {
      const isRed =
        flightDiscrepancyForm.severity === "red" ||
        flightDiscrepancyForm.is_grounding;

      const { error: discrepancyError } = await supabase
        .from("aircraft_discrepancies")
        .insert({
          company_id: company.id,
          aircraft_id: selectedAircraft.id,
          flight_log_id: newFlight.id,
          title: flightDiscrepancyForm.title.trim(),
          description: flightDiscrepancyForm.description.trim(),
          category: flightDiscrepancyForm.category,
          severity: isRed ? "red" : flightDiscrepancyForm.severity,
          is_grounding: flightDiscrepancyForm.is_grounding,
          status: "open",
        });

      if (discrepancyError) {
        setSavingFlight(false);
        alert(discrepancyError.message);
        return;
      }
    }

    const updatedTach = tachIn !== null ? tachIn : null;

    const updatedTotalTime =
      calculatedFlightTime !== null && selectedAircraft.total_time != null
        ? Number(selectedAircraft.total_time) +
          Number(calculatedFlightTime)
        : selectedAircraft.total_time;

    if (updatedTach !== null || calculatedFlightTime !== null) {
      const { error: aircraftUpdateError } = await supabase
        .from("aircraft")
        .update({
          current_tach:
            updatedTach !== null ? updatedTach : selectedAircraft.current_tach,
          total_time: updatedTotalTime,
        })
        .eq("id", selectedAircraft.id);

      if (aircraftUpdateError) {
        setSavingFlight(false);
        alert(aircraftUpdateError.message);
        return;
      }

      setSelectedAircraft({
        ...selectedAircraft,
        current_tach:
          updatedTach !== null ? updatedTach : selectedAircraft.current_tach,
        total_time: updatedTotalTime,
      });

      loadAircraft(company.id);
    }

    /* THEN YOUR EXISTING RESET CODE CONTINUES */

    setFlightForm({
      pilot: "",
      copilot: "",
      flight_date: "",
      departure: "",
      destination: "",
      hobbs_out: "",
      hobbs_in: "",
      tach_out: "",
      tach_in: "",
      flight_time: "",
      landings: "",
      notes: "",
    });

    setAddFlightDiscrepancy(false);

    setFlightDiscrepancyForm({
      title: "",
      description: "",
      category: "other",
      severity: "yellow",
      is_grounding: false,
    });

    setSavingFlight(false);
    setShowFlightForm(false);

    loadFlightLogs(selectedAircraft.id);
    loadDiscrepancies(selectedAircraft.id);
  }

  const personal = company?.workspaceType === "Individual";
  const single = personal && aircraft.length === 1;
  function goToPlane(view) {
    setCompletionId(null);
    setSetupTarget(null);
    setActiveView(view);
    if (view === "fleet") loadAircraft(company.id,true);
    else openAircraftDashboard(selectedAircraft ?? aircraft[0]);
    window.scrollTo(0,0);
  }
  function manageAircraft() {
    setSelectedAircraft(null);
    setSetupTarget(null);
    setActiveView("fleet");
    loadAircraft(company.id);
    window.scrollTo(0,0);
  }
  if (consoleRows) return <Platform rows={consoleRows} update={setConsoleRows} exit={signOut}/>;
  if (!session) {
    return (
      <div className="app-shell">
        <div className="dashboard">
          <main className="content">
            <section className="card ss-login">
              <SkyBrand/>
              <div style={{marginTop:12,color:"#E5EAF2"}}>Your AI Mentor for Safer Flying</div>
              <h1 className="hero-title">{signup?"Create your account":help?"Reset your password":"Sign in"}</h1>
              <form onSubmit={help?e=>{e.preventDefault();requestMail()}:submitAccess}>
                <p className="section-text">
                  {signup
                    ? "Invitation required. Use the exact email address approved for your account."
                    : help ? "Enter your account email to receive a password reset link." : "Access your aircraft, flight logs and maintenance records."}
                </p>
                {signup && (
                  <label>
                    Account type
                    <select
                      className="input"
                      value={kind}
                      onChange={(e) => K(e.target.value)}
                    >
                      <option value="fleet">Company fleet</option>
                      <option value="personal">Personal aircraft</option>
                    </select>
                  </label>
                )}
                {signup && (
                  <p>
                    {kind === "fleet"
                      ? "Your administrator assigns your fleet using your approved work email."
                      : "Your aircraft records will be kept in a separate personal workspace."}
                  </p>
                )}
                <div className="form-grid">
                  <label>
                    {signup && kind === "fleet" ? "Work email" : "Email"}
                    <input
                      className="input"
                      type="email"
                      autoComplete="email"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                    />
                  </label>
                  {!help && <Secret title="Password" visible={visible} show={show} fresh={signup} value={authPassword} change={setAuthPassword}/>}
                  {signup && <Secret title="Confirm password" visible={visible} show={show} fresh value={repeat} change={confirmPassword}/>}
                  {signup && repeat && repeat!==authPassword && <small role="alert">Passwords do not match.</small>}
                </div>
                {signup && <small>Use at least 12 characters.</small>}
                <p role="status">{notice}</p>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <button disabled={busy} className="primary-button">
                    {busy
                      ? "Please wait…"
                      : help ? "Send reset link" : signup
                        ? "Create account"
                        : "Sign In"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="secondary-button"
                    onClick={() => {
                      if(help)setHelp(false);else S(!signup);show(false);confirmPassword("");
                      N("");
                      setAuthPassword("");
                    }}
                  >
                    {signup||help ? "Back to sign in" : "Sign Up"}
                  </button>
                  {!signup&&!help&&<>
                    <button className="secondary-button" type="button" disabled={busy} onClick={()=>{setHelp(true);show(false);setAuthPassword("");N("")}}>Forgot password?</button>
                    <button className="secondary-button" type="button" disabled={busy} onClick={()=>requestMail(true)}>Resend confirmation</button>
                  </>}
                </div>
              </form>
            </section>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="dashboard">
        <div className="topbar">
          <div className="ss-workspace"><SkyBrand/>
            <div className="company-name">{company?.name}</div>
          </div>

          <div className="topbar-actions">
            {[
              "fleet",
              "maintenance",
              ...(!personal && isAdmin() ? ["admin"] : []),
              "logout",
            ].map((view) => (
              <button
                key={view}
                type="button"
                className="nav-button"
                onClick={() => {
                  if (view === "logout") return signOut();
                  if (single) return goToPlane(view === "maintenance" ? "maintenance-detail" : "fleet");
                  setSetupTarget(null);
                  if (view==="fleet" && company?.id) loadAircraft(company.id);
                  setActiveView(view);
                  setSelectedAircraft(null);
                  setDiscrepancies([]);
                  setMaintenanceEvents([]);
                  setDocuments([]);
                }}
              >
                {
                  {
                    fleet: personal ? "My Aircraft" : "Fleet Ops",
                    maintenance: "Maintenance",
                    admin: "Admin",
                    logout: "Sign Out",
                  }[view]
                }
              </button>
            ))}
          </div>
        </div>

        <main className="content">
          <style>{`.aircraft-card{flex-wrap:wrap}.fleet-status-badge.gray{background:#334155;color:#f1f5f9;border:1px solid #94a3b8}.status-light.gray{background:#94a3b8}.status-title.gray{font-size:26px;color:#cbd5e1}.ss-counts{display:grid;grid-template-columns:1fr 1fr;gap:14px;text-align:center;font-size:14px}.ss-counts strong{display:block;font-size:26px;margin-bottom:3px}.ss-setup{background:#1659bb;color:white;border:1px solid #69aaff;padding:12px;border-radius:10px;font-weight:700;cursor:pointer}`}</style>
          {activeView === "admin" && !personal && isAdmin() ? (
            <AdminPanel company={company} />
          ) : !selectedAircraft || activeView === "maintenance-detail" ? (
            <>
              {!(personal && selectedAircraft) && <section className="hero-grid">
                {personal ? <>
                  <div className="card">
                    <div className="eyebrow">PERSONAL AIRCRAFT</div>
                    <h1 className="hero-title">{activeView==="fleet" ? "My Aircraft" : "Maintenance"}</h1>
                    <p className="hero-text">{aircraft.length
                      ? "Open an aircraft to log flights and report discrepancies. Use Maintenance for inspections and service history."
                      : "Start with your aircraft’s registration, make and model. Meter readings are optional."}</p>
                  </div>
                  <div className="card" style={{textAlign:"center"}}>
                    <div className="stat-number">{aircraft.length}</div>
                    <div className="stat-label">Aircraft tracked</div>
                    <div className="stat-divider"/>
                    <button className="secondary-button" onClick={()=>{
                      setSelectedAircraft(null);
                      setSetupTarget(null);
                      if (activeView!=="fleet") loadAircraft(company.id);
                      if (!aircraft.length) {
                        setActiveView("fleet"); if (!showAircraftForm) toggleAddAircraft();
                        requestAnimationFrame(()=>document.querySelector("#owner-setup input")?.focus());
                      } else setActiveView(activeView==="fleet"?"maintenance":"fleet");
                    }}>{!aircraft.length?"Add your first aircraft":activeView==="fleet"?"View maintenance":"My Aircraft"}</button>
                  </div>
                </> : <>
                <div className="card">
                  <div className="eyebrow">FLEET OPERATIONS</div>
                  <h1 className="hero-title">{activeView==="maintenance"?"Fleet maintenance":"Fleet overview"}</h1>
                  <p className="hero-text">
                    Track aircraft status, tach time, total time, inspections,
                    oil changes, discrepancies, and FlightAware links from a
                    centralized fleet dashboard.
                  </p>
                </div>

                <div className="card">
                  <div className="stat-number">{aircraft.length}</div>
                  <div className="stat-label">Aircraft in Fleet</div>
                  <div className="stat-divider" />
                  <div className="ss-counts" aria-label="Fleet status">
                    {[["green","Green","#4ade80"],["yellow","Yellow","#facc15"],["red","Red","#fb7185"],["gray","Unavailable","#cbd5e1"]].map(([key,label,tint])=>
                      <div key={key}><strong style={{color:tint}}>{aircraft.filter(p=>{
                        const state=fleetStatusMap[p.id];
                        return state?.color===key;
                      }).length}</strong>{label}</div>)}
                  </div>
                  {aircraft.some(p=>!fleetStatusMap[p.id] || fleetStatusMap[p.id].unavailable) &&
                    <p role="status">Some records are loading or unavailable.</p>}
                </div>
                </>}
              </section>}

              {activeView === "fleet" && (
                <>
                  <section className="fleet-section">
                    {(!personal || aircraft.length>0) && <><h2 className="section-title">{personal?"Aircraft overview":"Fleet"}</h2>
                    <p className="section-text">
                      Select an aircraft to open its operational dashboard.
                    </p></>}

                    {aircraft.length === 0 ? personal ? null : (
                      <div className="card empty-state">
                        No aircraft added yet.
                      </div>
                    ) : (
                      <div className="aircraft-row">
                        {aircraft.map((plane) => (
                          <div className="card aircraft-card" key={plane.id}>
                            <div>
                              <div className="aircraft-title-row">
                                <div className="aircraft-title">
                                  {plane.tail_number}
                                </div>

                                <span
                                  className={
                                    "fleet-status-badge " +
                                    (fleetStatusMap[plane.id]?.color || "gray")
                                  }
                                >
                                  {fleetStatusMap[plane.id]?.label || "CHECKING"}
                                </span>
                              </div>

                              <div className="aircraft-subtitle">
                                {plane.make} {plane.model}
                              </div>
                            </div>

                            <div className="metrics">
                              <div>
                                <div className="metric-label">{hoursLabel(plane)}</div>
                                <div className="metric-value">
                                  {hoursText(plane)}
                                </div>
                              </div>
                              <div>
                                <div className="metric-label">Total Time</div>
                                <div className="metric-value">
                                  {plane.total_time ?? "—"}
                                </div>
                              </div>
                            </div>

                            <button
                              className="small-button edit-button"
                              disabled={adding} onClick={() => startEditAircraft(plane)}
                            >
                              Edit
                            </button>

                            {fleetStatusMap[plane.id]?.incomplete && canManageMaintenance() &&
                              <button className="ss-setup" onClick={()=>startSetup(plane)}>Complete Aircraft Setup</button>}
                            {fleetStatusMap[plane.id]?.note && fleetStatusMap[plane.id].color!=="gray" && <small>{fleetStatusMap[plane.id].note}</small>}
                            <button
                              className="link-button"
                              onClick={() => openAircraftDashboard(plane)}
                            >
                              Open Dashboard
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="card">
                    <div className="section-header-row">
                      <div>
                        <h2 id="aircraft-management" className="section-title">{personal?"Aircraft setup":"Aircraft Management"}</h2>
                        <p className="section-text">
                          {personal?"Add an aircraft here. Use Edit on an existing aircraft to update its details.":"Add aircraft only when onboarding a new fleet asset."}
                        </p>
                      </div>

                      <button
                        className="secondary-button"
                        disabled={adding} onClick={toggleAddAircraft}
                      >
                        {showAircraftForm ? "Cancel" : "＋ Add Aircraft"}
                      </button>
                    </div>

                    {showAircraftForm && (
                      <div id="owner-setup" className="collapsible-form">
                        <QuickAdd form={form} setForm={setForm} save={addAircraft} busy={adding}/>
                      </div>
                    )}

                    {editingAircraftId && (
                      <div className="collapsible-form">
                        <h3>Edit Aircraft</h3>

                        <div className="form-grid">
                          <input
                            className="input"
                            placeholder="Tail Number"
                            value={editAircraftForm.tail_number}
                            onChange={(e) =>
                              setEditAircraftForm({
                                ...editAircraftForm,
                                tail_number: e.target.value,
                              })
                            }
                          />
                          <input
                            className="input"
                            placeholder="Make"
                            value={editAircraftForm.make}
                            onChange={(e) =>
                              setEditAircraftForm({
                                ...editAircraftForm,
                                make: e.target.value,
                              })
                            }
                          />
                          <input
                            className="input"
                            placeholder="Model"
                            value={editAircraftForm.model}
                            onChange={(e) =>
                              setEditAircraftForm({
                                ...editAircraftForm,
                                model: e.target.value,
                              })
                            }
                          />
                          <input
                            className="input"
                            placeholder="Airframe Serial Number"
                            value={editAircraftForm.serial_number}
                            onChange={(e) =>
                              setEditAircraftForm({
                                ...editAircraftForm,
                                serial_number: e.target.value,
                              })
                            }
                          />
                          <input
                            className="input"
                            placeholder="FlightAware URL"
                            value={editAircraftForm.flightaware_url}
                            onChange={(e) =>
                              setEditAircraftForm({
                                ...editAircraftForm,
                                flightaware_url: e.target.value,
                              })
                            }
                          />
                        </div>
                        <h3>Aircraft hours</h3><Hours f={editAircraftForm} set={setEditAircraftForm}/>
                        <AircraftLibrary form={editAircraftForm} setForm={setEditAircraftForm}/>
                        <details><summary>Edit maintenance dates and intervals</summary><QuickDates f={editAircraftForm} set={setEditAircraftForm}/></details>

                        <div className="flight-form-actions">
                          <button
                            className="primary-button"
                            onClick={updateAircraft}
                          >
                            Save Aircraft Changes
                          </button>

                          <button
                            className="secondary-button"
                            onClick={cancelEditAircraft}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {(!personal || aircraft.length>0) && <div className="danger-zone">
                      <h3>Delete Aircraft</h3>
                      <p>
                        Select an aircraft to permanently remove it from {personal?"your workspace":"the fleet"}.
                      </p>

                      <div className="form-grid">
                        <select
                          className="input"
                          value={aircraftToDelete}
                          onChange={(e) => setAircraftToDelete(e.target.value)}
                        >
                          <option value="">Select aircraft...</option>
                          {aircraft.map((plane) => (
                            <option key={plane.id} value={plane.id}>
                              {plane.tail_number} — {plane.make} {plane.model}
                            </option>
                          ))}
                        </select>

                        <button
                          className="danger-button"
                          onClick={deleteAircraft}
                        >
                          Delete Aircraft
                        </button>
                      </div>
                    </div>}
                  </section>
                </>
              )}

              {activeView === "maintenance" && (!personal || aircraft.length>0) && (
                <section className="card">
                  <h2 className="section-title">Maintenance Center</h2>
                  <p className="section-text">
                    Select an aircraft to view inspections, maintenance events,
                    discrepancies, and compliance items.
                  </p>

                  <div className="aircraft-row">
                    {aircraft.map((plane) => (
                      <div className="card aircraft-card" key={plane.id}>
                        <div>
                          <div className="aircraft-title">
                            {plane.tail_number}
                          </div>
                          <div className="aircraft-subtitle">
                            {plane.make} {plane.model}
                          </div>
                        </div>

                        <div className="metrics">
                          <div>
                            <div className="metric-label">{hoursLabel(plane)}</div>
                            <div className="metric-value">
                              {hoursText(plane)}
                            </div>
                          </div>

                          <div>
                            <div className="metric-label">Total Time</div>
                            <div className="metric-value">
                              {plane.total_time ?? "—"}
                            </div>
                          </div>
                        </div>

                        <button
                          className="link-button"
                          onClick={() => {
                            setDiscrepancies([]);
                            setMaintenanceEvents([]);
                            setSelectedAircraft(plane);
                            setCompletionId(null);
                            setActiveView("maintenance-detail");

                            loadDiscrepancies(plane.id);
                            loadMaintenanceEvents(plane.id);
                            loadDocuments(plane.id);
                          }}
                        >
                          Open Maintenance Dashboard
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {activeView === "maintenance-detail" && selectedAircraft && (
                <section className="card">
                  <button
                    className="back-button"
                    onClick={() => {
                      if (single) return goToPlane("fleet");
                      setSelectedAircraft(null);
                      setSetupTarget(null); setActiveView("maintenance");
                    }}
                  >
                    {single ? "← Aircraft overview" : "← Back to Maintenance Center"}
                  </button>

                  <h2 className="section-title">
                    Maintenance Dashboard — {selectedAircraft.tail_number}
                  </h2>

                  <p className="section-text">
                    Airframe, engine, propeller, inspection, discrepancy, and
                    compliance tracking.
                  </p>

                  <style>
                    {
                      ".maintenance-summary-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px;margin:18px 0}.maintenance-summary-grid .summary-tile{background:#172944;border:1px solid #ffffff20;border-radius:12px;padding:12px 9px}.maintenance-summary-grid .metric-label{font-size:12px;color:#bfd2ec;min-height:32px}.maintenance-summary-grid .metric-value{font-size:21px;font-weight:700}"
                    }
                  </style>
                  <div className="maintenance-summary-grid">
                    <div className="summary-tile">
                      <div className="metric-label">{hoursLabel(selectedAircraft)}</div>
                      <div className="metric-value">
                        {hoursText(selectedAircraft)}
                      </div>
                    </div>

                    <div className="summary-tile">
                      <div className="metric-label">Airframe Total Time</div>
                      <div className="metric-value">
                        {selectedAircraft.total_time ?? "—"}
                      </div>
                    </div>

                    <div className="summary-tile">
                      <div className="metric-label">Open Discrepancies</div>
                      <div className="metric-value">{discrepancies.length}</div>
                    </div>

                    <div className="summary-tile">
                      <div className="metric-label">Open Maintenance</div>
                      <div className="metric-value">
                        {maintenanceEvents.length}
                      </div>
                    </div>

                    <div className="summary-tile red">
                      <div className="metric-label">Overdue Items</div>
                      <div className="metric-value">
                        {
                          maintenanceEvents.filter(
                            (item) =>
                              getMaintenanceStatus(item).color === "red",
                          ).length
                        }
                      </div>
                    </div>

                    <div className="summary-tile yellow">
                      <div className="metric-label">Upcoming Items</div>
                      <div className="metric-value">
                        {
                          maintenanceEvents.filter(
                            (item) =>
                              getMaintenanceStatus(item).color === "yellow",
                          ).length
                        }
                      </div>
                    </div>
                  </div>
                  {canManageMaintenance() && (
                    <MaintenanceOnboarding
                      initialEvent={completionId} startOpen={setupTarget===selectedAircraft.id}
                      key={selectedAircraft.id}
                      aircraft={selectedAircraft}
                      company={company}
                      onApproved={() =>
                        loadMaintenanceEvents(selectedAircraft.id)
                      }
                    />
                  )}
                </section>
              )}
            </>
          ) : (
            <>
              {canManageMaintenance()&&<QuickSummary plane={selectedAircraft} setup={()=>startSetup(selectedAircraft)}/>}
              {!personal&&<Estimates plane={selectedAircraft}/>}
              {personal ? <OwnerOverview reload={loadMaintenanceEvents} key={selectedAircraft.id} plane={selectedAircraft}
                status={aircraftStatus} issues={discrepancies} events={maintenanceEvents}
                checks={checks} manage={manageAircraft} editable={canManageMaintenance()}
                setup={()=>startSetup(selectedAircraft)} maintenance={()=>goToPlane("maintenance-detail")}
                classify={getMaintenanceStatus} report={canAddDiscrepancy()}
                flightOpen={showFlightForm} reportOpen={showDiscrepancyForm} />
                : <>              <section className="hero-grid">
                <div className="card">
                  <div className="eyebrow">AIRCRAFT DASHBOARD</div>
                  <h1 className="hero-title">{selectedAircraft.tail_number}</h1>
                  <p className="hero-text">
                    {selectedAircraft.make} {selectedAircraft.model}
                  </p>

                  <div className="metrics dashboard-metrics">
                    <div>
                      <div className="metric-label">{hoursLabel(selectedAircraft)}</div>
                      <div className="metric-value">
                        {hoursText(selectedAircraft)}
                      </div>
                    </div>
                    <div>
                      <div className="metric-label">Total Time</div>
                      <div className="metric-value">
                        {selectedAircraft.total_time ?? "—"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className={"card status-card " + aircraftStatus.color}>
                  <div className={"status-light " + aircraftStatus.color} />
                  <div className={"status-title " + aircraftStatus.color}>
                    {aircraftStatus.label}
                  </div>
                  <div className="status-message">{aircraftStatus.message}</div>
                  {aircraftStatus.incomplete && canManageMaintenance() &&
                    <button style={{marginTop:16}} className="ss-setup" onClick={()=>startSetup(selectedAircraft)}>Complete Aircraft Setup</button>}
                </div>
              </section>

              <section className="card">
                <h2 className="section-title">Status Drivers</h2>
                <p className="section-text">
                  These are the items forcing the aircraft status color.
                </p>

                {discrepancies.length === 0 &&
                maintenanceDrivers.length === 0 ? (
                  <div className="empty-small">
                    {aircraftStatus.note || "No alerts in the recorded items."}
                  </div>
                ) : (
                  <div className="status-list">
                    {aircraftStatus.note && <p>{aircraftStatus.note}</p>}
                    {discrepancies.map((item) => (
                      <div className="status-item" key={item.id}>
                        <div>
                          <div className={"severity-dot " + item.severity} />
                        </div>

                        <div className="status-item-body">
                          <div className="status-item-title">
                            {item.title || "Untitled Discrepancy"}
                          </div>

                          <div className="status-item-meta">
                            Discrepancy · {item.category} ·{" "}
                            {item.is_grounding ? "Grounding" : "Non-grounding"}
                          </div>

                          <div className="status-item-description">
                            {item.description}
                          </div>
                        </div>

                        <div className="status-actions">
                          <button
                            className="small-button"
                            onClick={() => showDiscrepancyDetails(item)}
                          >
                            Details
                          </button>
                          <button
                            className="small-button edit-button"
                            onClick={() => editDiscrepancy(item)}
                          >
                            Edit
                          </button>
                          {canCloseDiscrepancy() && (
                            <button
                              className="small-button close-button"
                              onClick={() => closeDiscrepancy(item.id)}
                            >
                              Close
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                    {maintenanceDrivers.map((item) => (
                      <div className="status-item" key={item.id}>
                        <div>
                          <div
                            className={"severity-dot " + item.computed.color}
                          />
                        </div>

                        <div className="status-item-body">
                          <div className="status-item-title">
                            {item.item_name}
                          </div>
                          <div className="status-item-meta">
                            Maintenance · {item.category} ·{" "}
                            {item.computed.label}
                          </div>
                          <div className="status-item-description">
                            {item.computed.reason}
                          </div>
                        </div>

                        <div className="status-actions">
                          <button
                            className="small-button"
                            onClick={() => showMaintenanceDetails(item)}
                          >
                            Details
                          </button>

                          {canManageMaintenance() && (
                            <button
                              className="small-button"
                              onClick={() => {
                                setCompletionId(item.id);
                                setActiveView("maintenance-detail");
                              }}
                            >
                              Record completion
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

</>}
              <section className="card">
                <div className="section-header-row">
                  <div>
                    <h2 className="section-title">Flight Log</h2>
                    <p className="section-text">
                      Recent sorties, flight hours, landings, and crew tracking.
                    </p>
                  </div>

                  <button id="ss-flight"
                    className="small-button"
                    onClick={() => {
                      const latestFlight = flightLogs[0];

                      if (!showFlightForm && latestFlight) {
                        setFlightForm((prev) => ({
                          ...prev,
                          hobbs_out: latestFlight.hobbs_in || "",
                          tach_out: latestFlight.tach_in || "",
                          departure: latestFlight.destination || "",
                        }));
                      }

                      setShowFlightForm(!showFlightForm);
                    }}
                  >
                    {showFlightForm ? "Close" : "+ Add Flight"}
                  </button>
                </div>

                {showFlightForm && (
                  <>
                    <div className="flight-form-grid">
                      <input
                        className="input"
                        placeholder="Pilot"
                        value={flightForm.pilot}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            pilot: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Co-Pilot"
                        value={flightForm.copilot}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            copilot: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        type="date"
                        value={flightForm.flight_date}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            flight_date: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Departure"
                        value={flightForm.departure}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            departure: e.target.value.toUpperCase(),
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Destination"
                        value={flightForm.destination}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            destination: e.target.value.toUpperCase(),
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Hobbs Out"
                        value={flightForm.hobbs_out}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            hobbs_out: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Hobbs In"
                        value={flightForm.hobbs_in}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            hobbs_in: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Tach Out"
                        value={flightForm.tach_out}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            tach_out: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Tach In"
                        value={flightForm.tach_in}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            tach_in: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Flight Hours"
                        value={flightForm.flight_time}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            flight_time: e.target.value,
                          })
                        }
                      />

                      <input
                        className="input"
                        placeholder="Landings"
                        value={flightForm.landings}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            landings: e.target.value,
                          })
                        }
                      />

                      <textarea
                        className="input"
                        placeholder="Notes"
                        value={flightForm.notes}
                        onChange={(e) =>
                          setFlightForm({
                            ...flightForm,
                            notes: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="flight-form-actions">
                      <button
                        className="primary-button"
                        onClick={saveFlightLog}
                        disabled={savingFlight}
                      >
                        {savingFlight ? "Saving..." : "Save Flight"}
                      </button>

                      <button
                        className="secondary-button flight-discrepancy-button"
                        type="button"
                        onClick={() =>
                          setAddFlightDiscrepancy(!addFlightDiscrepancy)
                        }
                      >
                        {addFlightDiscrepancy
                          ? "Remove Discrepancy"
                          : "+ Add Discrepancy to Flight"}
                      </button>
                    </div>
                  </>
                )}

                {addFlightDiscrepancy && (
                  <div className="collapsible-form">
                    <div className="form-grid">
                      <input
                        className="input"
                        placeholder="Discrepancy Title"
                        value={flightDiscrepancyForm.title}
                        onChange={(e) =>
                          setFlightDiscrepancyForm({
                            ...flightDiscrepancyForm,
                            title: e.target.value,
                          })
                        }
                      />

                      <select
                        className="input"
                        value={flightDiscrepancyForm.category}
                        onChange={(e) =>
                          setFlightDiscrepancyForm({
                            ...flightDiscrepancyForm,
                            category: e.target.value,
                          })
                        }
                      >
                        <option value="airframe">Airframe</option>
                        <option value="avionics">Avionics</option>
                        <option value="electrical">Electrical</option>
                        <option value="engine">Engine</option>
                        <option value="propeller">Propeller</option>
                        <option value="landing_gear">Landing Gear</option>
                        <option value="fuel">Fuel System</option>
                        <option value="other">Other</option>
                      </select>

                      <select
                        className="input"
                        value={flightDiscrepancyForm.severity}
                        onChange={(e) =>
                          setFlightDiscrepancyForm({
                            ...flightDiscrepancyForm,
                            severity: e.target.value,
                          })
                        }
                      >
                        <option value="yellow">Yellow — Non-grounding</option>
                        <option value="red">
                          Red — Grounding / Do Not Fly
                        </option>
                      </select>
                    </div>

                    <textarea
                      className="input textarea"
                      placeholder="Describe discrepancy from this flight..."
                      value={flightDiscrepancyForm.description}
                      onChange={(e) =>
                        setFlightDiscrepancyForm({
                          ...flightDiscrepancyForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>
                )}

                {flightLogs.length === 0 ? (
                  <div className="empty-small">
                    No flight logs recorded yet.
                  </div>
                ) : (
                  <div className="flight-log-table">
                    <div className="flight-log-header">
                      <div>Status</div>
                      <div>Date</div>
                      <div>Route</div>
                      <div>Crew</div>
                      <div>Hobbs</div>
                      <div>Tach</div>
                      <div>Time</div>
                      <div>Landings</div>
                      <div>Actions</div>
                    </div>

                    {flightLogs.slice(0, 3).map((flight) => (
                      <div className="flight-log-row" key={flight.id}>
                        <div>
                          <span
                            className={
                              "flight-status-dot " +
                              getFlightStatusColor(flight)
                            }
                            title={
                              getFlightStatusColor(flight) === "green"
                                ? "No linked discrepancies"
                                : getFlightStatusColor(flight) === "yellow"
                                  ? "Linked non-grounding discrepancy"
                                  : "Linked grounding or red discrepancy"
                            }
                          />
                        </div>

                        <div>{flight.flight_date || "—"}</div>

                        <div>
                          <strong>
                            {flight.departure || "—"} →{" "}
                            {flight.destination || "—"}
                          </strong>
                        </div>

                        <div>
                          {flight.pilot || "—"}
                          {flight.copilot ? " / " + flight.copilot : ""}
                        </div>

                        <div>
                          {flight.hobbs_out || "—"} → {flight.hobbs_in || "—"}
                        </div>

                        <div>
                          {flight.tach_out || "—"} → {flight.tach_in || "—"}
                        </div>

                        <div>{flight.flight_time || "—"} hrs</div>

                        <div>{flight.landings || 0}</div>
                        <div>
                          <button
                            type="button"
                            className="small-button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setSelectedFlightLog(flight);
                              setShowFlightDetails(true);
                            }}
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {canAddDiscrepancy() && (
                <section className="card">
                  <div className="section-header-row">
                    <div>
                      <h2 className="section-title">Discrepancies</h2>
                      <p className="section-text">
                        Add freeform pilot or maintenance notes. Photo and voice
                        capture will be added next.
                      </p>
                    </div>

                    <button id="ss-report"
                      className="secondary-button"
                      onClick={() =>
                        setShowDiscrepancyForm(!showDiscrepancyForm)
                      }
                    >
                      {showDiscrepancyForm ? "Cancel" : "+ Add Discrepancy"}
                    </button>
                  </div>

                  {showDiscrepancyForm && (
                    <div className="collapsible-form">
                      <div className="form-grid">
                        <input
                          className="input"
                          placeholder="Short Title"
                          value={discrepancyForm.title}
                          onChange={(e) =>
                            setDiscrepancyForm({
                              ...discrepancyForm,
                              title: e.target.value,
                            })
                          }
                        />

                        <select
                          className="input"
                          value={discrepancyForm.category}
                          onChange={(e) =>
                            setDiscrepancyForm({
                              ...discrepancyForm,
                              category: e.target.value,
                            })
                          }
                        >
                          <option value="airframe">Airframe</option>
                          <option value="avionics">Avionics</option>
                          <option value="electrical">Electrical</option>
                          <option value="engine">Engine</option>
                          <option value="propeller">Propeller</option>
                          <option value="landing_gear">Landing Gear</option>
                          <option value="environmental">
                            Environmental / Cabin
                          </option>
                          <option value="fuel">Fuel System</option>
                          <option value="hydraulic">Hydraulic System</option>
                          <option value="documentation">Documentation</option>
                          <option value="other">Other</option>
                        </select>

                        <select
                          className="input"
                          value={discrepancyForm.severity}
                          onChange={(e) =>
                            setDiscrepancyForm({
                              ...discrepancyForm,
                              severity: e.target.value,
                            })
                          }
                        >
                          <option value="yellow">Yellow — Non-grounding</option>
                          <option value="red">
                            Red — Grounding / Do Not Fly
                          </option>
                        </select>
                      </div>

                      <textarea
                        className="input textarea"
                        placeholder="Describe the discrepancy..."
                        value={discrepancyForm.description}
                        onChange={(e) =>
                          setDiscrepancyForm({
                            ...discrepancyForm,
                            description: e.target.value,
                          })
                        }
                      />

                      <div className="discrepancy-actions">
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={discrepancyForm.is_grounding}
                            onChange={(e) =>
                              setDiscrepancyForm({
                                ...discrepancyForm,
                                is_grounding: e.target.checked,
                                severity: e.target.checked
                                  ? "red"
                                  : discrepancyForm.severity,
                              })
                            }
                          />
                          Grounding item / aircraft should not fly
                        </label>

                        <button
                          className="primary-button"
                          onClick={addDiscrepancy}
                        >
                          Save Discrepancy
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {canManageMaintenance() && (
                <section className="card">
                  <div className="section-header-row">
                    <div>
                      <h2 className="section-title">Maintenance</h2>
                      <p className="section-text">
                        Track recurring or one-time maintenance requirements
                        such as oil changes, annual inspections, IFR/static
                        checks, ELT batteries, engine events, or propeller
                        events.
                      </p>
                    </div>

                    <button
                      className="secondary-button"
                      onClick={() =>
                        setShowMaintenanceForm(!showMaintenanceForm)
                      }
                    >
                      {showMaintenanceForm
                        ? "Cancel"
                        : "+ Add Maintenance Event"}
                    </button>
                  </div>

                  {showMaintenanceForm && (
                    <div className="collapsible-form">
                      <div className="maintenance-grid">
                        <input
                          className="input"
                          placeholder="Item Name, e.g. Oil Change"
                          value={maintenanceForm.item_name}
                          onChange={(e) =>
                            setMaintenanceForm({
                              ...maintenanceForm,
                              item_name: e.target.value,
                            })
                          }
                        />

                        <select
                          className="input"
                          value={maintenanceForm.component}
                          onChange={(e) =>
                            setMaintenanceForm({
                              ...maintenanceForm,
                              component: e.target.value,
                            })
                          }
                        >
                          <option value="airframe">Airframe</option>
                          {ssSaved(selectedAircraft)?.confirmed && ssSaved(selectedAircraft).values.engines==="1" ? <>
                            <option value="engine">Engine</option>
                            {ssSaved(selectedAircraft).values.prop!=="None" && <option value="propeller">Propeller</option>}
                          </> : <>
                          <option value="left_engine">Left Engine</option>
                          <option value="right_engine">Right Engine</option>
                          <option value="left_prop">Left Propeller</option>
                          <option value="right_prop">Right Propeller</option>
                          </>}
                          <option value="avionics">Avionics</option>
                          <option value="other">Other</option>
                        </select>

                        <select
                          className="input"
                          value={maintenanceForm.item_type}
                          onChange={(e) =>
                            setMaintenanceForm({
                              ...maintenanceForm,
                              item_type: e.target.value,
                            })
                          }
                        >
                          <option value="inspection">Inspection</option>
                          <option value="service">Service</option>
                          <option value="replacement">Replacement</option>
                          <option value="overhaul">Overhaul</option>
                          <option value="compliance">Compliance</option>
                        </select>

                        <select
                          className="input"
                          value={maintenanceForm.category}
                          onChange={(e) =>
                            setMaintenanceForm({
                              ...maintenanceForm,
                              category: e.target.value,
                            })
                          }
                        >
                          <option value="maintenance">Maintenance</option>
                          <option value="inspection">Inspection</option>
                          <option value="certification">Certification</option>
                          <option value="engine">Engine</option>
                          <option value="propeller">Propeller</option>
                          <option value="avionics">Avionics</option>
                          <option value="other">Other</option>
                        </select>

                        <select
                          className="input"
                          value={maintenanceForm.interval_type}
                          onChange={(e) =>
                            setMaintenanceForm({
                              ...maintenanceForm,
                              interval_type: e.target.value,
                            })
                          }
                        >
                          <option value="hours">Hours</option>
                          <option value="months">Months / Date</option>
                          <option value="both">Hours and Date</option>
                        </select>

                        <div>
                          <div className="field-label">Last Completed Date</div>
                          <input
                            className="input"
                            type="date"
                            value={maintenanceForm.last_completed_date}
                            onChange={(e) => {
                              const lastDate = e.target.value;

                              setMaintenanceForm({
                                ...maintenanceForm,
                                last_completed_date: lastDate,
                                due_date: calculateDueDate(
                                  lastDate,
                                  maintenanceForm.interval_months,
                                ),
                              });
                            }}
                          />
                        </div>

                        <div>
                          <div className="field-label">Last Completed Tach</div>
                          <input
                            className="input"
                            placeholder="e.g. 3673"
                            value={maintenanceForm.last_completed_tach}
                            onChange={(e) =>
                              setMaintenanceForm({
                                ...maintenanceForm,
                                last_completed_tach: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div>
                          <div className="field-label">Interval Hours</div>
                          <input
                            className="input"
                            placeholder="e.g. 50"
                            value={maintenanceForm.interval_hours}
                            onChange={(e) => {
                              const intervalHours = e.target.value;

                              setMaintenanceForm({
                                ...maintenanceForm,
                                interval_hours: intervalHours,
                                due_tach: calculateDueTach(
                                  maintenanceForm.last_completed_tach,
                                  intervalHours,
                                ),
                              });
                            }}
                          />
                        </div>

                        <div>
                          <div className="field-label">Interval Months</div>
                          <input
                            className="input"
                            placeholder="e.g. 12"
                            value={maintenanceForm.interval_months}
                            onChange={(e) => {
                              const intervalMonths = e.target.value;

                              setMaintenanceForm({
                                ...maintenanceForm,
                                interval_months: intervalMonths,
                                due_date: calculateDueDate(
                                  maintenanceForm.last_completed_date,
                                  intervalMonths,
                                ),
                              });
                            }}
                          />
                        </div>

                        <div>
                          <div className="field-label">Due Tach</div>
                          <input
                            className="input"
                            placeholder="Auto or manual"
                            value={maintenanceForm.due_tach}
                            onChange={(e) =>
                              setMaintenanceForm({
                                ...maintenanceForm,
                                due_tach: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div>
                          <div className="field-label">Due Date</div>
                          <input
                            className="input"
                            type="date"
                            value={maintenanceForm.due_date}
                            onChange={(e) =>
                              setMaintenanceForm({
                                ...maintenanceForm,
                                due_date: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div>
                          <div className="field-label">
                            Yellow Warning Threshold (%)
                          </div>
                          <input
                            className="input"
                            placeholder="e.g. 5"
                            value={maintenanceForm.warning_percent}
                            onChange={(e) =>
                              setMaintenanceForm({
                                ...maintenanceForm,
                                warning_percent: e.target.value,
                              })
                            }
                          />
                        </div>
                      </div>

                      <textarea
                        className="input textarea"
                        placeholder="Maintenance notes..."
                        value={maintenanceForm.notes}
                        onChange={(e) =>
                          setMaintenanceForm({
                            ...maintenanceForm,
                            notes: e.target.value,
                          })
                        }
                      />

                      <button
                        className="primary-button"
                        onClick={addMaintenanceEvent}
                      >
                        Save Maintenance Event
                      </button>
                    </div>
                  )}
                </section>
              )}
              <section className="card">
                <h2 className="section-title">Aircraft Documents</h2>

                <p className="section-text">
                  Upload annual inspections, invoices, discrepancy photos,
                  registrations, logbook images, and maintenance records.
                </p>

                {canUploadDocuments() && (
                  <div className="document-upload-row">
                    <label className="upload-button">
                      {uploadingDocument ? "Uploading..." : "Upload Document"}

                      <input
                        type="file"
                        hidden
                        onChange={uploadAircraftDocument}
                      />
                    </label>
                  </div>
                )}

                {documents.length === 0 ? (
                  <div className="empty-small">
                    No aircraft documents uploaded yet.
                  </div>
                ) : (
                  <div className="document-list">
                    {documents.map((doc) => {
                      return (
                        <div className="document-item" key={doc.id}>
                          <div>
                            <div className="document-title">{doc.title}</div>

                            <div className="document-meta">
                              {doc.file_type || "Unknown type"}
                            </div>
                          </div>

                          <button
                            type="button"
                            className="small-button"
                            onClick={async () => {
                              const { data, error } = await supabase.storage
                                .from("aircraft-documents")
                                .createSignedUrl(doc.file_path, 60);
                              if (error)
                                return alert(
                                  "Document unavailable. Check access.",
                                );
                              window.location.assign(data.signedUrl);
                            }}
                          >
                            Open
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {showFlightDetails && selectedFlightLog && (
            <div className="modal-backdrop">
              <div className="modal-card">
                <div className="section-header-row">
                  <div>
                    <h2 className="section-title">Flight Details</h2>
                    <p className="section-text">
                      {selectedFlightLog.departure || "—"} →{" "}
                      {selectedFlightLog.destination || "—"} ·{" "}
                      {selectedFlightLog.flight_date || "No date"}
                    </p>
                  </div>

                  <button
                    className="small-button"
                    onClick={() => {
                      setShowFlightDetails(false);
                      setSelectedFlightLog(null);
                    }}
                  >
                    Close
                  </button>
                </div>

                <div className="detail-grid">
                  <div>
                    <strong>Pilot</strong>
                    <p>{selectedFlightLog.pilot || "—"}</p>
                  </div>

                  <div>
                    <strong>Co-Pilot</strong>
                    <p>{selectedFlightLog.copilot || "—"}</p>
                  </div>

                  <div>
                    <strong>Hobbs</strong>
                    <p>
                      {selectedFlightLog.hobbs_out || "—"} →{" "}
                      {selectedFlightLog.hobbs_in || "—"}
                    </p>
                  </div>

                  <div>
                    <strong>Tach</strong>
                    <p>
                      {selectedFlightLog.tach_out || "—"} →{" "}
                      {selectedFlightLog.tach_in || "—"}
                    </p>
                  </div>

                  <div>
                    <strong>Flight Time</strong>
                    <p>{selectedFlightLog.flight_time || "—"} hrs</p>
                  </div>

                  <div>
                    <strong>Landings</strong>
                    <p>{selectedFlightLog.landings || 0}</p>
                  </div>
                </div>

                <div className="modal-actions">
                  <button
                    className="secondary-button"
                    onClick={() => startEditFlight(selectedFlightLog)}
                  >
                    Edit Flight
                  </button>
                  <button
                    className="primary-button"
                    onClick={() => {
                      alert("Flight-linked discrepancy creation coming next.");

                      setDiscrepancyForm({
                        title: "",
                        description: "",
                        category: "other",
                        severity: "yellow",
                        is_grounding: false,
                        flight_log_id: selectedFlightLog.id,
                      });

                      setShowFlightDetails(false);
                    }}
                  >
                    + Add Discrepancy to This Flight
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function AdminPanel({ company }) {
  const [data, D] = useState(null),
    [busy, B] = useState(false),
    [note, N] = useState(""),
    [kind, K] = useState("fleet");
  const roles = ["pilot", "maintenance", "admin"];
  async function run(op = "list", args = {}) {
    B(true);
    N("");
    try {
      const { data, error } = await supabase.rpc("tracker_admin", { op, args });
      if (error) throw error;
      D(data);
      N(
        op === "invite"
          ? "Invitation created. Share it below."
          : op === "list"
            ? ""
            : "Saved.",
      );
    } catch (e) {
      N(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    run();
  }, []);
  const input = { display: "grid", gap: 6, minWidth: 0 };
  const bar = {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 12,
  };
  const line = {
    ...bar,
    borderTop: "1px solid #ffffff26",
    paddingTop: 14,
    overflowWrap: "anywhere",
  };
  const button = { width: "auto", padding: "10px 14px", margin: 0 };
  const btn = (t, fn) => (
    <button
      type="button"
      style={button}
      className="secondary-button"
      onClick={fn}
    >
      {t}
    </button>
  );
  return (
    <fieldset disabled={busy} style={{ border: 0, minWidth: 0, padding: 0 }}>
      <section className="card">
        <div className="eyebrow">ADMINISTRATION</div>
        <div style={bar}>
          <h2 style={{ flex: 1 }}>{company.name} · Access</h2>
          {btn("Refresh", () => run())}
        </div>
        <div role="status">{busy ? "Loading…" : note}</div>
        {data && (
          <>
            {!data.domain && data.canSet && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const domain = new FormData(e.currentTarget)
                    .get("domain")
                    .trim()
                    .toLowerCase();
                  if (
                    confirm(
                      "Use @" +
                        domain +
                        " for " +
                        company.name +
                        "? Only individually invited addresses can join. Changing this later requires Supabase.",
                    )
                  )
                    run("domain", { domain });
                }}
              >
                <p>
                  Check that this workspace contains only aircraft you intend to
                  share. Fleet members can see every aircraft in it.
                </p>
                <label style={input}>
                  Fleet work email domain
                  <input
                    className="input"
                    name="domain"
                    required
                    placeholder="company.com"
                  />
                </label>
                <button className="primary-button">Set work domain</button>
              </form>
            )}
            {!data.domain && !data.canSet && (
              <p>Fleet invitations are not enabled for this workspace.</p>
            )}
            {(data.domain || data.owner) && (
              <form
                key={data.pending.length}
                onSubmit={(e) => {
                  e.preventDefault();
                  const args = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  if (
                    confirm(
                      "Approve " +
                        args.email +
                        " for " +
                        (kind === "personal"
                          ? "a separate personal workspace"
                          : company.name + " as " + args.role) +
                        "?",
                    )
                  )
                    run("invite", args);
                }}
              >
                <h3>Invite a user</h3>
                <div className="form-grid">
                  <label style={input}>
                    Account type
                    <select
                      name="kind"
                      className="input"
                      value={kind}
                      onChange={(e) => K(e.target.value)}
                    >
                      <option value="fleet">Company fleet</option>
                      {data.owner && (
                        <option value="personal">Personal aircraft</option>
                      )}
                    </select>
                  </label>
                  <label style={input}>
                    {kind === "fleet" ? "Work email" : "Personal email"}
                    <input
                      className="input"
                      type="email"
                      name="email"
                      required
                      placeholder={
                        kind === "fleet" && data.domain
                          ? "name@" + data.domain
                          : "name@example.com"
                      }
                    />
                  </label>
                  {kind === "fleet" && (
                    <label style={input}>
                      Role
                      <select name="role" className="input">
                        {roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <p>
                  {kind === "personal"
                    ? "Creates a private workspace with no access to this fleet."
                    : "Pilots log flights and report discrepancies. Maintenance manages aircraft and service records. Admins can also manage fleet access."}
                </p>
                <button
                  className="primary-button"
                  disabled={kind === "fleet" && !data.domain}
                >
                  Create invitation
                </button>
                <small style={{ display: "block" }}>
                  Valid for seven days. Choose Email draft or Copy invitation
                  below to share.
                </small>
              </form>
            )}
            <h3>Invitations</h3>
            {!data.pending.length && <p>No outstanding invitations.</p>}
            {data.pending.map((i) => {
              const message =
                "SkySensei Maintenance: You are invited to " +
                (i.kind === "personal"
                  ? "track your personal aircraft"
                  : company.name) +
                ". Open " +
                "https://maintenance.skysensei.ai" +
                " and choose Sign Up → " +
                (i.kind === "personal"
                  ? "Personal aircraft"
                  : "Company fleet") +
                ". Use " +
                i.email +
                " and verify your email before " +
                new Date(i.expires).toLocaleString() +
                ". If you already registered, sign in.";
              return (
                <div style={line} key={i.email}>
                  <div style={{ flex: "1 1 250px" }}>
                    <b>{i.email}</b>
                    <br />
                    {i.kind} · {i.role} · {i.status} ·{" "}
                    {new Date(i.expires).toLocaleDateString()}
                  </div>
                  {i.status === "Pending" && (
                    <>
                      <a
                        style={{ color: "#94d6ff" }}
                        href={
                          "mailto:" +
                          encodeURIComponent(i.email) +
                          "?subject=Aircraft%20Tracker%20invitation&body=" +
                          encodeURIComponent(message)
                        }
                      >
                        Email draft
                      </a>
                      {btn("Copy invitation", async () => {
                        try {
                          await navigator.clipboard.writeText(message);
                          N("Copied.");
                        } catch {
                          prompt("Copy invitation", message);
                        }
                      })}
                      {btn(
                        "Cancel invite",
                        () =>
                          confirm("Cancel invitation for " + i.email + "?") &&
                          run("cancel", { email: i.email }),
                      )}
                    </>
                  )}
                  {btn(
                    "Renew",
                    () =>
                      confirm(
                        "Authorize " +
                          i.email +
                          " for another seven days as " +
                          i.role +
                          "?",
                      ) && run("renew", { email: i.email }),
                  )}
                </div>
              );
            })}
            <h3>Members · {data.members.length}</h3>
            {data.members.map((m) => (
              <div key={m.id} style={line}>
                <div style={{ flex: "1 1 250px" }}>
                  <b>{m.email}</b>
                  <br />
                  {m.paused ? "Inactive" : "Active"} · {m.role}
                </div>
                {!m.locked && (
                  <>
                    {!m.paused && (
                      <select
                        aria-label={"Role for " + m.email}
                        className="input"
                        style={{ width: "auto" }}
                        value={m.role}
                        onChange={(e) => {
                          const role = e.target.value;
                          if (
                            confirm(
                              "Change " +
                                m.email +
                                " from " +
                                m.role +
                                " to " +
                                role +
                                "?",
                            )
                          )
                            run("role", { id: m.id, role });
                        }}
                      >
                        {roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    )}
                    {btn(
                      m.paused ? "Reactivate" : "Deactivate",
                      () =>
                        confirm(
                          (m.paused
                            ? "Restore " + m.role + " access for "
                            : "Remove fleet access for ") +
                            m.email +
                            "?",
                        ) && run(m.paused ? "restore" : "pause", { id: m.id }),
                    )}
                  </>
                )}
              </div>
            ))}
          </>
        )}
      </section>
    </fieldset>
  );
}

function Platform({rows,update,exit}){
 const [q,search]=useState(""),[stage,filter]=useState(""),[draft,set]=useState(null),[note,msg]=useState(""),[busy,lock]=useState(false)
 const today=new Date().toISOString().slice(0,10)
 const expired=r=>r.ends && r.ends<today
 const active=rows.filter(r=>r.stage==="Active"&&!expired(r))
 const usd=n=>Number(n).toLocaleString("en-US",{style:"currency",currency:"USD"})
 const stages=["Internal","Trial","Active","Suspended"]
 async function sync(edit=null){
 if(edit?.stage==="Suspended"&&!edit.cmd&&!window.confirm("Block access to "+edit.name+" for all members?"))return
 if(edit?.cmd==="cancel"&&!window.confirm("Cancel this invitation? The workspace and plan will remain."))return
 lock(true);msg("")
 try{
 const {data,error}=await supabase.rpc("platform_console",{edit})
 if(error){msg(error.message);return}
 if(!Array.isArray(data)){await exit();return}
 update(data);set(null);if(edit?.cmd==="create"){search(edit.name.trim());filter("")}
 msg(edit?.cmd==="create"?"Workspace created. Copy the invitation below and send it to the administrator.":edit?"Saved.":"Updated.")
 }catch{msg("Connection failed. Refresh before retrying.")}finally{lock(false)}
 }
 const shown=rows.filter(r=>r.name.toLowerCase().includes(q.toLowerCase())&&(!stage||stage===(r.stage||"Unclassified")))
 return <div className="app-shell"><main className="pa">
 <style>{`
 .pa{max-width:1140px;margin:auto;color:#edf5ff;background:#091527;padding:clamp(15px,3vw,40px);border-radius:22px;text-align:left}
 .pa header,.pa article,.pa section{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:16px 0}
 .pa header,.pa article{justify-content:space-between}
 .pa article,.pa form,.pa section div{padding:17px;border:1px solid #304760;border-radius:15px;background:#10213b}
 .pa section div,.pa label{flex:1 1 138px}
 .pa strong{display:block;font-size:24px;margin-top:8px}
 .pa small,.pa label{display:block;color:#bed0e6;font-size:14px}
 .pa button,.pa input,.pa select{border:1px solid #405979;color:white;background:#102844;padding:12px;border-radius:10px;width:auto;max-width:100%;font-size:15px;box-sizing:border-box}
 .pa button{cursor:pointer;font-weight:600}.pa button:hover,.pa button[type=submit]{background:#2365d9}
 .pa input{flex:1}.pa label>*{display:block;width:100%;margin-top:6px}
 .pa h1{font-size:29px;margin:6px 0}.pa article b{flex:1 1 190px;overflow-wrap:anywhere}
 `}</style>
 <header><div><SkyBrand moduleName="Platform Admin"/><h1>Customer overview</h1></div>
 <button disabled={busy||!!draft} onClick={()=>sync()}>Refresh</button><button onClick={exit}>Sign out</button></header>
 <section>{[["Workspaces",rows.length],["Aircraft",rows.reduce((n,r)=>n+r.aircraft,0)],["Active plans",active.length],["Current trials",rows.filter(r=>r.stage==="Trial"&&!expired(r)).length],["Monthly recurring",usd(active.reduce((n,r)=>n+Number(r.monthly),0))]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</section>
 <small>Monthly recurring revenue uses unexpired active plans in USD. Internal accounts are excluded. Dates use UTC.</small>
 {!draft&&<section><button style={{background:"#2264d4"}} disabled={busy} onClick={()=>{msg("");set({cmd:"create",name:"",email:"",domain:"",category:"Fleet",stage:"Trial",monthly:"0",ends:new Date(Date.now()+13*86400000).toISOString().slice(0,10)})}}>+ New customer</button></section>}
 <p role="status">{note}</p>
 {draft?<form onSubmit={e=>{e.preventDefault();sync(draft)}}><h2>{draft.cmd?"New customer":draft.name}</h2>
 {draft.cmd&&<section>{[["name","Workspace name"],["email","Administrator email"],...(draft.category==="Fleet"?[["domain","Work domain (company.com)"]]:[])].map(([k,l])=><label key={k}>{l}<input required type={k==="email"?"email":"text"} disabled={busy} value={draft[k]} onChange={e=>set({...draft,[k]:e.target.value})}/></label>)}</section>}
 <section>{[["category","Account",["Fleet","Individual"]],["stage","Plan status",draft.cmd?["Trial","Active"]:["Trial","Active","Suspended"]],["monthly","Monthly USD"],["ends","End date"]].map(([k,label,opts])=>{
 const props={value:draft[k]??"",onChange:e=>set({...draft,[k]:e.target.value}),required:k!=="ends"||draft.stage==="Trial",disabled:busy||(k==="category"&&!draft.cmd)}
 return <label key={k}>{label}{opts?<select {...props}><option value="">Choose…</option>{opts.map(x=><option key={x}>{x}</option>)}</select>:k==="monthly"?<input type="number" min="0" step=".01" {...props}/>:<input type="date" {...props}/>}</label>})}</section>
 <p>End dates include the full UTC day. Suspended and expired plans block workspace access. Active plans count toward revenue immediately, even before signup. No charges or emails are sent automatically.</p>
 <button type="submit" disabled={busy}>{draft.cmd?"Create workspace & invitation":"Save subscription"}</button> <button type="button" disabled={busy} onClick={()=>set(null)}>Cancel</button></form>:<>
 <section><input aria-label="Search customers" placeholder="Search workspaces" value={q} onChange={e=>search(e.target.value)}/><select aria-label="Filter plans" value={stage} onChange={e=>filter(e.target.value)}><option value="">All plans</option>{[...stages,"Unclassified"].map(x=><option key={x}>{x}</option>)}</select></section>
 {shown.map(r=><article key={r.id}><b>{r.name}<small>{r.category||"Unclassified"} · {r.aircraft} aircraft · {r.members} member(s)</small></b>
 <span style={{color:expired(r)?"#ffc27a":"#66ddcd"}}>{r.stage||"Unclassified"}<small>{expired(r)?"Expired ":r.ends?"Ends ":""}{r.ends}</small></span>
 <span>{r.monthly==null?"—":usd(r.monthly)+" / mo"}</span>
 {r.stage!=="Internal"&&<button disabled={busy} onClick={()=>{msg("");set(r)}}>Edit plan</button>}
 {r.invite&&<div style={{width:"100%",overflowWrap:"anywhere"}}><small>{r.invite.email} · {r.invite.status} · {new Date(r.invite.expires).toLocaleString()}</small>
 <section>{r.invite.status==="Pending"&&<>
 <button disabled={busy||expired(r)||r.stage==="Suspended"} onClick={async()=>{
 const invitation="You’re invited to administer a SkySensei Maintenance workspace: "+r.name+". Open https://maintenance.skysensei.ai and choose Sign Up → "+(r.category==="Fleet"?"Company fleet":"Personal aircraft")+". Use "+r.invite.email+", then confirm your email and sign in. Invitation expires "+new Date(r.invite.expires).toUTCString()+"."
 try{await navigator.clipboard.writeText(invitation);msg("Copied. Send the invitation to "+r.invite.email)}catch{window.prompt("Copy invitation",invitation)}
 }}>Copy invitation</button>
 <button disabled={busy} onClick={()=>sync({cmd:"cancel",id:r.id,expires:r.invite.expires})}>Cancel invitation</button></>}
 <button disabled={busy||expired(r)||r.stage==="Suspended"} onClick={()=>sync({cmd:"renew",id:r.id,expires:r.invite.expires})}>Renew for 7 days</button></section></div>}</article>)}
 {!shown.length&&<p>No matching customers.</p>}</>}
 </main></div>
}

function Secret({title,visible,show,fresh,value,change}){
 const id="access-"+title.toLowerCase().replaceAll(" ","-")
 return <div style={{minWidth:0}}>
 <label htmlFor={id} style={{display:"block"}}>{title}</label>
 <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) 44px",gap:6,alignItems:"center"}}>
 <input id={id} name={id} className="input" style={{minWidth:0,width:"100%",boxSizing:"border-box",height:56,margin:0}} type={visible?"text":"password"} required minLength={fresh?12:undefined} autoComplete={fresh?"new-password":"current-password"} value={value} onChange={e=>change(e.target.value)}/>
 <button type="button" style={{width:44,minWidth:44,maxWidth:44,height:44,margin:0,padding:0,display:"grid",placeItems:"center",borderRadius:12,color:"white",background:"#192a44",border:"1px solid #405979",cursor:"pointer"}} aria-label={(visible?"Hide ":"Show ")+title} aria-pressed={visible} onClick={()=>show(!visible)}>
 <svg aria-hidden="true" width="21" height="18" viewBox="0 0 24 20" stroke="currentColor" fill="none" strokeWidth="2"><path d="M2 10Q12 -5 22 10Q12 25 2 10Z"/><circle cx="12" cy="10" r="3"/>{visible&&<path d="M3 1L21 19"/>}</svg>
 </button></div></div>
}

function Recovery(){
 const [user,set]=useState(null),[pw,write]=useState(""),[repeat,confirm]=useState(""),[visible,show]=useState(false)
 const [busy,lock]=useState(false),[note,msg]=useState("Checking your link…")
 const invalid="This link is invalid or expired. Return to sign in and request a new email."
 useEffect(()=>{
   let live=true
   async function check(){
     try{
       const {data:{session}}=await supabase.auth.getSession()
       if(!live)return
       if(failedLink||!session||callback.get("type")!=="recovery"||callback.get("access_token")!==session.access_token)return msg(invalid)
       const {data,error}=await supabase.auth.getUser()
       if(!live)return
       if(error||data.user?.id!==session.user.id)return msg(invalid)
       history.replaceState(null,"","/?reset=1")
       callback.delete("access_token");callback.delete("refresh_token")
       set(data.user);msg("")
     }catch{if(live)msg(invalid)}
   }
   check()
   return ()=>{live=false}
 },[])
 async function save(e){
   e.preventDefault()
   if(pw!==repeat)return msg("Passwords do not match.")
   lock(true)
   try{
     const {data}=await supabase.auth.getUser()
     if(data.user?.id!==user.id)return msg("Your session changed. Request a new link.")
     const {error}=await supabase.auth.updateUser({password:pw})
     if(error)return msg(error.code==="same_password"?"Choose a different password.":"Password not saved. Check password requirements or request a new link.")
     set(null);write("");confirm("");show(false)
     msg("Password changed. Sign in with your new password.")
     await supabase.auth.signOut({scope:"local"})
   }catch{msg("Connection interrupted. Try signing in before requesting another link.")}finally{lock(false)}
 }
 return <div className="app-shell"><main className="dashboard"><section className="card">
 <SkyBrand/><h1>{recovery?"Reset password":"Email link"}</h1>
 {user&&<form onSubmit={save}><p>{user.email} · Use at least 12 characters.</p>
 <Secret title="New password" visible={visible} show={show} fresh value={pw} change={write}/>
 <Secret title="Confirm password" visible={visible} show={show} fresh value={repeat} change={confirm}/>
 <button disabled={busy} className="primary-button">Save new password</button></form>}
 <p role="status">{note}</p>
 <button className="secondary-button" disabled={busy} onClick={async()=>{if(user)await supabase.auth.signOut({scope:"local"});location.replace("/")}}>Back to sign in</button>
 </section></main></div>
}

function SkyBrand({moduleName="Maintenance"}){
  return <span className="ss-brand">
    <style>{`.ss-login.card,.pa{background:linear-gradient(120deg,#061326,#0B1B3B 65%,#1B3A6B);border-top:1px solid #4fa3ff}.ss-brand strong{font-style:normal}.ss-brand{display:inline-flex;align-items:center;gap:12px;text-align:left;vertical-align:middle;font:italic 700 29px/1.05 Arial,sans-serif;color:white;letter-spacing:-1px}
.ss-brand svg{flex:none;width:65px;height:50px}
.ss-brand b{color:#4FA3FF;font-weight:inherit}
.ss-brand strong{display:block;font:700 10px/1.3 Arial,sans-serif;letter-spacing:2.2px;text-transform:uppercase;margin-top:5px;color:#c3d8ef}
.ss-workspace{display:flex;flex-wrap:wrap;gap:10px 24px;align-items:center;min-width:0;overflow-wrap:anywhere}
.app-shell .topbar:has(.ss-brand){flex-wrap:wrap;gap:16px;height:auto;padding-block:18px}
.app-shell .topbar-actions:has(button){flex-wrap:wrap;max-width:100%}
.ss-workspace .company-name{font-size:18px}
.ss-login{max-width:850px;margin:auto}
.ss-login h1.hero-title{font-size:clamp(28px,4vw,40px);margin:26px 0 10px}
.ss-login form p.section-text{margin-bottom:20px}`}</style>
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 138" width="64" height="50" aria-hidden="true">
<defs>
<linearGradient id="ssSilver" x2="90%" y2="40%"><stop stopColor="#8ea7c9"/><stop offset=".6" stopColor="#e5eaf2"/><stop offset="1" stopColor="#ffffff"/></linearGradient>
<linearGradient id="ssOrbit" x2="90%" y2="20%"><stop stopColor="#0070ea"/><stop offset=".6" stopColor="#73e6ff"/><stop offset="1" stopColor="#1599ff"/></linearGradient>
</defs>
<path fill="url(#ssSilver)" d="M49 6Q43 39 86 59Q105 68 113 81Q72 115 31 81Q53 87 76 81Q15 82 24 46Q38 63 67 69Q31 53 31 32Q37 19 49 6M83 53Q83 39 93 28Q94 41 102 51Q97 38 98 23Q110 14 125 10Q106 40 119 79Q108 64 83 53"/>
<path fill="#4fa3ff" d="M78 111Q101 103 121 87Q130 101 134 120Q124 105 78 111"/>
<path fill="url(#ssOrbit)" d="M32 91C-17 136 91 112 145 57C179 22 141 23 120 31C158 15 197 23 148 64C93 113  -43 152 32 91Z"/>
</svg>
    <span>Sky<b>Sensei</b><strong>{moduleName}</strong></span>
  </span>
}

function recordStatus(issues,events,tach,available,now){
  const overdue=events.some(e=>planFlag(e,tach,now,[60,20,30,10]).rank===0);
  const grounding=issues.some(i=>i.is_grounding||i.severity==="red");
  const color=overdue||grounding?"red":issues.length?"yellow":available?"green":"gray";
  const reasons=[grounding?"Grounding discrepancy":issues.length?"Open discrepancy":null,overdue?"Overdue maintenance":null,!available?"Records loading or unavailable":null].filter(Boolean);
  return {color,label:color==="gray"?"Unavailable":color.toUpperCase(),message:reasons.join(" · ")||"No open discrepancies or overdue maintenance recorded."};
}
function planFlag(e,tach,now,limits){
  const [pd,ph,sd,sh]=limits;
  const valid=n=>n!=null&&String(n).trim()!==""&&Number.isFinite(+n)&&+n>=0;
  const date=e.due_date;
  const dt=new Date(date+"T00:00:00Z");
  const d=date&&Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===date?
    (+dt-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000:null;
  const h=valid(e.due_tach)&&valid(tach)?Math.round((e.due_tach-tach)*100)/100:null;
  const missing=(d===null&&(!!date||e.interval_months>0))||(h===null&&(e.due_tach!=null||e.interval_hours>0))||(d===null&&h===null)||e.history_status==="unknown";
  const hit=(days,hours)=>(d!==null&&d<=days)||(h!==null&&h<=hours);
  const rank=hit(-1,-0.01)?0:hit(0,0)?1:hit(sd,sh)?2:hit(pd,ph)?3:missing?4:5;
  const detail=[d!==null&&dt.toLocaleDateString("en-US",{timeZone:"UTC",month:"short",day:"numeric",year:"numeric"})+" · "+(d===0?"Today":Math.abs(d)+" days "+(d<0?"overdue":"left")),
    h!==null&&"Tach "+Number(e.due_tach).toLocaleString("en-US")+" · "+Math.abs(h)+" hrs "+(h<0?"overdue":"left"),missing&&rank!==4&&"Missing data"].filter(Boolean);
  return {rank,detail,label:["Overdue","Due now","Due soon","Plan maintenance","Missing data","Upcoming"][rank],color:["#ff8989","#ff8989","#ffad67","#ffdb68","#bdcde1","#72baff"][rank]};
}

function isoToday(now=new Date()){
 return new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
function displayDate(value){
 const d=new Date(value+"T00:00:00Z");
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value?d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}):null;
}
function appointment(e,today){
 const a=e.ss_booking;
 if(!a)return ["Not scheduled","#bbcce1"];
 if(!displayDate(a.date))return ["Check appointment date","#ffad67"];
 if(a.started)return ["In progress","#72baff"];
 if(a.date<today)return ["Appointment passed · verify completion","#ffad67"];
 if(e.due_date&&a.date>e.due_date)return ["Scheduled after deadline","#ff8989"];
 return ["Scheduled","#72baff"];
}
function plannerBadge(e,today){
  if(e.ss_booking && [3,5].includes(e.flag.rank)) return appointment(e,today);
  return [e.flag.label,e.flag.color];
}
function PlannerBadge({e}){
  const [label,color]=plannerBadge(e,isoToday());
  return <strong style={{color}}>{label}</strong>;
}
function Booking({e,editable,reload}){
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const a=e.ss_booking;
  const [label,tint]=appointment(e,isoToday());
  if(a===undefined)return <small>Booking unavailable</small>;
  async function save(value){
    setBusy(true);setError("");
    try{
      let q=supabase.from("aircraft_maintenance_events").update({ss_booking:value}).eq("id",e.id).eq("aircraft_id",e.aircraft_id).eq("status","active");
      for(const k of ["due_date","due_tach","last_completed_date","last_completed_tach","ss_booking"])
        q=e[k]==null?q.is(k,null):q.eq(k,k==="ss_booking"?JSON.stringify(e[k]):e[k]);
      const result=await q.select("id").single();
      if(result.error||!result.data)throw Error();
      setOpen(false);await reload(e.aircraft_id);
    }catch{setError("Could not confirm save. Refresh and check the item before retrying.")}
    finally{setBusy(false)}
  }
  return <div style={{marginTop:10}}>
    <div className="so-line"><small><b style={{color:tint}}>{a && [3,5].includes(e.flag.rank)?"Appointment":label}</b>{a&&" · "+[displayDate(a.date),a.shop].filter(Boolean).join(" · ")}</small>
    {editable&&!open&&<button type="button" onClick={()=>setOpen(true)}>{a?"Edit appointment":"Schedule"}</button>}</div>
    {a?.date>e.due_date&&e.due_date&&<small style={{color:"#ff8989"}}>Appointment after due date</small>}
    {error&&<p role="alert">{error}</p>}
    {open&&editable&&<form onSubmit={ev=>{ev.preventDefault();const f=Object.fromEntries(new FormData(ev.currentTarget));if(!displayDate(f.date)||f.date<isoToday()&&f.date!==a?.date)return setError("Choose today or a future date.");
      if(f.started&&f.date>isoToday())return setError("Enter the actual start date before marking work in progress.");
      if(e.due_date&&f.date>e.due_date&&!window.confirm("This appointment is after the recorded deadline. Save anyway?"))return;
      save({...f,started:!!f.started})}}>
      <p>Record a booking here after contacting the shop. No request will be sent.</p>
      <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
      {[["date","Appointment date","date"],["shop","Facility","text"],["cost","Estimated cost ($)","number"],["duration","Expected downtime (days)","number"],["notes","Notes","text"]].map(([name,label,type])=>
        <label key={name} style={{display:"block",margin:"10px 0"}}>{label}<input style={{display:"block",width:"100%",boxSizing:"border-box",padding:9,colorScheme:"dark"}} type={type} name={name} defaultValue={a?.[name]??""} required={name==="date"} min={type==="date"?(!a||a.date>=isoToday()?isoToday():undefined):type==="number"?0:undefined} step={type==="number"?"0.01":undefined} maxLength={700}/></label>)}
      <label><input type="checkbox" name="started" defaultChecked={a?.started}/> Work in progress</label>
      <p>Record completed service in the full schedule.</p>
      <div className="so-actions"><button>Save appointment</button><button type="button" onClick={()=>setOpen(false)}>Cancel</button>
      {a&&<button type="button" onClick={()=>{if(window.confirm("Remove booking from SkySensei only?"))save(null)}}>Remove booking</button>}</div>
      </fieldset></form>}
  </div>
}

function OwnerOverview({reload,plane,status,issues,events,checks,manage,editable,setup,maintenance,classify,report,flightOpen,reportOpen}){
  function jump(id,open){
    const button=document.getElementById(id);
    if(!button)return;
    if(!open)button.click();
    requestAnimationFrame(()=>button.closest("section")?.scrollIntoView({block:"start"}));
  }
  const tones={green:"#50dfa1",red:"#ff8282",yellow:"#ffd071",gray:"#c3d1e4"};
  const [limits,setLimits]=useState(()=>{
    try{const v=JSON.parse(localStorage.getItem("ss-plan:"+plane.id));if(Array.isArray(v)&&v.length===4&&v.every(n=>Number.isFinite(n)&&n>0)&&v[0]>v[2]&&v[1]>v[3])return v}catch{}
    return [60,20,30,10]
  });
  const [now,setNow]=useState(new Date());
  useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),60000);return ()=>clearInterval(timer)},[]);
  const rows=events.map(e=>({...e,flag:planFlag(e,plane.current_tach,now,limits)})).sort((a,b)=>
    a.flag.rank-b.flag.rank ||
    (a.due_date||"9999").localeCompare(b.due_date||"9999") ||
    (a.due_tach??Infinity)-(b.due_tach??Infinity));
  const [engineNote,setEngineNote]=useState("Checking engine records");
  const gaps=[status.note,editable?engineNote:"Engine data not checked",rows.some(e=>e.flag.rank===4||e.flag.detail.includes("Missing data"))?"Review maintenance data":""].filter(Boolean);
  const {color:tone,label:badge,message}=recordStatus(issues,events,plane.current_tach,!status.unavailable,now);
  const fmt=n=>n!=null&&n!==""&&Number(n)>=0?Number(n).toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:2}):"—";
  return <div className="so">
    <style>{`
    .so{display:grid;grid-template-columns:1.2fr 1fr;gap:16px;margin-bottom:18px;font-variant-numeric:tabular-nums}
    .so .card{padding:22px 24px;border-radius:20px;min-width:0;margin:0;overflow-wrap:anywhere}
    .so .so-head{grid-column:1/-1;border-top:2px solid #4fa3ff;background:linear-gradient(112deg,#0b1b3b,#113460)}
    .so-line,.so-row,.so-bar{display:flex;align-items:center;justify-content:space-between;gap:14px}
    .so-line,.so-bar{flex-wrap:wrap}.so h1,.so h2,.so p{margin:0}.so h1{font-size:34px;letter-spacing:-1px}
    .so h2{font-size:19px}.so p,.so small{font-size:14px;color:#bfd2e9;line-height:1.5;display:block}
    .so p{margin-top:10px}.so .so-value{font-size:24px}.so .so-status{padding:7px 13px;border:1px solid;border-radius:24px;font-weight:bold}
    .so-row,.so-bar{border-top:1px solid #ffffff21;padding-top:13px;margin-top:13px}
    .so-row span:last-child{text-align:right}.so button{border-radius:10px;background:#142f51;color:#e5f3ff;border:1px solid #43658a;padding:10px 14px;cursor:pointer;font-weight:700;min-height:42px}
    .so button:first-child{background:#155cc1;color:white}.so button:hover{border-color:#8acfff}
    .so .so-actions{display:flex;gap:9px;flex-wrap:wrap}.so .so-full{grid-column:1/-1}
    @media(max-width:760px){.so{grid-template-columns:1fr;gap:10px}.so .card{padding:17px}.so h1{font-size:28px}.so .so-value{font-size:20px}.so .so-actions{width:100%}.so button{flex:1}}
    `}</style>
    <section className="card so-head">
      <div className="so-line">
        <div><h1>{plane.tail_number}</h1><small>{plane.make} {plane.model}</small></div>
        <div><small>{hoursLabel(plane)}</small><b className="so-value">{hoursText(plane,fmt)}</b></div>
        <div><small>Airframe total time</small><b className="so-value">{fmt(plane.total_time)}</b></div>
        <span className="so-status" style={{color:tones[tone]}}>{badge}</span>
      </div>
      <p>{message}</p>
      {gaps.length>0&&<details style={{marginTop:10}}><summary style={{cursor:"pointer",color:"#bfd2e9"}}>Record details</summary><small>{gaps.join(" · ")}</small></details>}
      <div className="so-bar">
        <div className="so-actions">
          <button onClick={()=>jump("ss-flight",flightOpen)}>+ Add flight</button>
          {report && <button onClick={()=>jump("ss-report",reportOpen)}>Report discrepancy</button>}
          {editable && status.incomplete && <button onClick={setup}>Complete Aircraft Setup</button>}
        </div>
        <button onClick={manage}>Manage aircraft</button>
      </div>
    </section>
    <section className="card">
      <div className="so-line"><h2>Maintenance planner</h2><button onClick={maintenance}>Full schedule →</button></div>
      <Estimates plane={plane}/>
      <details style={{marginTop:14}}><summary style={{cursor:"pointer"}}>Planning alerts · {limits[0]} days / {limits[1]} hrs</summary>
      <p>Either limit triggers an alert. These settings apply to this dashboard on this device only.</p>
      <form onSubmit={ev=>{ev.preventDefault();const v=Array.from(new FormData(ev.currentTarget).values(),Number);
      if(v[0]<=v[2]||v[1]<=v[3])return alert("Planning thresholds must exceed due soon thresholds.");
      try{localStorage.setItem("ss-plan:"+plane.id,JSON.stringify(v));setLimits(v);ev.currentTarget.closest("details").open=false}catch{alert("Device storage unavailable.")}}}>
      {["Plan · days","Plan · hrs","Due soon · days","Due soon · hrs"].map((label,i)=><label className="so-line" key={label}>{label}<input name={"v"+i} type="number" style={{width:95,padding:8}} min={1} required defaultValue={limits[i]}/></label>)}
      <button>Save thresholds</button></form></details>
      {checks.events!==plane.id?<p>Schedule not yet available.</p>:!rows.length?<p>No active items recorded.</p>:rows.map(e=>
        <article key={e.id} style={{borderTop:"1px solid #ffffff23",marginTop:15,paddingTop:15}}>
          <div className="so-line"><b>{e.item_name.replace(/ · [a-f0-9]{6}$/i,"").replace(/ · (left|right) · /i,(_,side)=>" · "+side[0].toUpperCase()+side.slice(1)+" · ")}</b><PlannerBadge e={e}/></div>
          {e.flag.detail.map(line=><small key={line}>{line}</small>)}{e.due_date&&e.due_tach!=null&&<small>Whichever occurs first</small>}
          <Booking e={e} editable={editable} reload={reload}/>
        </article>)}
    </section>
    <section className="card"><h2>{(ssSaved(plane)?.confirmed ? ssSaved(plane).values : ssMatch(plane)?.values)?.engines==="1"?"Engine":"Engines"} · time since overhaul</h2>
      {editable?<EngineReadings plane={plane} report={setEngineNote}/>:<p>Maintenance access required.</p>}
    </section>
    <section className="card so-full"><h2>Open discrepancies{checks.issues===plane.id?" · "+issues.length:""}</h2>
      {checks.issues!==plane.id?<p>Discrepancies not yet available.</p>:!issues.length?<p>None recorded.</p>:
        [...issues].sort((a,b)=>Number(b.is_grounding||b.severity==="red")-Number(a.is_grounding||a.severity==="red")).map(i=>
        <div key={i.id} className="so-row"><b>{i.title||i.description||"Untitled discrepancy"}</b><span style={{color:tones[i.is_grounding?"red":i.severity]}}>{i.is_grounding?"Grounding":i.severity||"Open"}</span></div>)}
    </section>
  </div>
}

const ssFields = {
  engines:["Engines","1","2","3","4","Other"],
  power:["Powerplant","Piston","Turboprop","Jet","Electric","Other"],
  prop:["Propeller","Fixed pitch","Constant speed","Ground adjustable","Other","None"],
  gear:["Landing gear","Fixed","Retractable","Other"],
  pressure:["Pressurized","Yes","No"]
};
function ssKey(v){return (v||"").toUpperCase().replace(/[^A-Z0-9]/g,"")}
const ssTypes=[];
function ssFamily(make,aliases,models,n,gear,prop,pressure,power="Piston"){
  for(const group of models.split(" ")){
    const [name,...extra]=group.split("/");
    ssTypes.push({make,aliases:aliases.split(" "),name,codes:[name,...extra].map(ssKey),
      values:{engines:n,power,gear,prop,pressure}});
  }
}
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","172/C172/SKYHAWK","1","","","No");
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","150/C150 152/C152 172S/C172S/SKYHAWK172S/172SSKYHAWK", "1","Fixed","Fixed pitch","No");
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","182/C182/SKYLANE 206/C206/U206/T206", "1","Fixed","Constant speed","No");
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","210/C210","1","Retractable","Constant speed","");
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","310/C310","2","Retractable","Constant speed","No");
ssFamily("Cessna","CESSNA CESSNAAIRCRAFT TEXTRONAVIATION","340/C340/340A 414/C414/414A 421/C421/421C/C421C/421B","2","Retractable","Constant speed","Yes");
ssFamily("Piper","PIPER PIPERAIRCRAFT","Cherokee Warrior/PA28161/PA28151 Archer/PA28181","1","Fixed","","No");
ssFamily("Piper","PIPER PIPERAIRCRAFT","Arrow/PA28R/PA28R200/PA28R201","1","Retractable","Constant speed","No");
ssFamily("Piper","PIPER PIPERAIRCRAFT","Saratoga/PA32 PA28","1","","","No");
ssFamily("Piper","PIPER PIPERAIRCRAFT","Seminole/PA44/PA44180 Seneca/PA34/PA34200/PA34220T","2","Retractable","Constant speed","No");
ssFamily("Beechcraft","BEECH BEECHCRAFT RAYTHEON TEXTRONAVIATION","Bonanza/A36/G36/BE36/V35 Debonair/BE33/33","1","Retractable","Constant speed","No");
ssFamily("Beechcraft","BEECH BEECHCRAFT RAYTHEON TEXTRONAVIATION","Baron58/58/BE58/B58/G58/BARONG58 Baron55/BARON55/BE55/B55","2","Retractable","Constant speed","No");
ssFamily("Cirrus","CIRRUS CIRRUSAIRCRAFT CIRRUSDESIGN","SR20 SR22/SR22T","1","Fixed","Constant speed","No");
ssFamily("Diamond","DIAMOND DIAMONDAIRCRAFT","DA40/DA40NG","1","Fixed","","No");
ssFamily("Diamond","DIAMOND DIAMONDAIRCRAFT","DA42/DA42NG","2","Retractable","Constant speed","No");
ssFamily("Van's","VAN VANS VANSAIRCRAFT","RV-3 RV-4 RV-6/RV6A RV-7/RV7A RV-8/RV8A RV-9/RV9A RV-10 RV-12/RV12IS RV-14/RV14A","1","Fixed","","No");
ssFamily("Mooney","MOONEY MOONEYAIRCRAFT","M20/M20C/M20E/M20F/M20J/M20K/M20R/M20TN","1","Retractable","Constant speed","");
ssFamily("Beechcraft","BEECH BEECHCRAFT RAYTHEON TEXTRONAVIATION","Baron","2","Retractable","Constant speed","");
function ssMatch(f){
  const make=ssKey(f.make), model=ssKey(f.model);
  const kit = /^RV(3|4|6|7|8|9|10|12|14)(A|IS)?$/.test(model);
  if(!model)return null;
  return ssTypes.find(t=> (!make||t.aliases.includes(make)||(kit&&t.make==="Van's")) &&
    t.codes.some(c=>(model===c && (make||!/^[0-9]+$/.test(c)))||
      t.aliases.some(a=>model===a+c)))||null;
}
function ssIdentity(f){return ssKey(f.make)+":"+ssKey(f.model)}
function ssSaved(f){
  const c=f.ss_config;
  return c?.identity===ssIdentity(f)?c:null;
}
function AircraftLibrary({form:f,setForm:set}){
  const match=ssMatch(f), saved=ssSaved(f);
  const values=saved?.values||match?.values||{};
  function change(next,confirmed=false){
    set({...f,ss_config:{identity:ssIdentity(f),values:next,confirmed}});
  }
  return <section style={{padding:16,border:"1px solid #395976",borderRadius:14,margin:"14px 0",background:"#10233e"}}>
    <strong style={{color:"#84caff"}}>Aircraft configuration · {saved?.confirmed?"Confirmed":match?"Suggested":"Custom"}</strong>
    <p>{match?match.make+" "+f.model.trim()+" · ":""}{saved?.confirmed?"Your saved configuration takes priority.":match?"Review typical equipment against your aircraft, including any modifications.":"Enter your installed equipment or leave unknown fields blank."}</p>
    {f.ss_config&&!saved&&<p role="alert">Model or make changed. Review the new settings before confirming.</p>}
    <div style={{display:"grid",gap:12,gridTemplateColumns:"repeat(auto-fit,minmax(min(180px,100%),1fr))"}}>
      {Object.entries(ssFields).map(([key,[title,...options]])=><label key={key}>{title}
        <select className="input" style={{width:"100%"}} value={values[key]||""} onChange={ev=>change({...values,[key]:ev.target.value})}>
          <option value="">Unknown</option>{options.map(v=><option key={v}>{v}</option>)}
        </select></label>)}
    </div>
    <label style={{display:"block",marginTop:14}}><input type="checkbox" style={{width:"auto"}} checked={!!saved?.confirmed} onChange={ev=>change(values,ev.target.checked)}/> I confirm the entered equipment matches this aircraft.</label>
    {!saved?.confirmed && f.ss_config && !f.originalConfig && <button type="button" className="secondary-button" style={{display:"block",width:"auto",margin:"10px 0"}} onClick={()=>set({...f,ss_config:null})}>Skip configuration</button>}
    <small>Optional. You can confirm equipment later.</small>
  </section>
}
function ssPayload(f){
  const config=ssSaved(f);
  const references=quickNotes(f);
  const mode=meterMode(f);
  return {ss_config:{...(config?.confirmed?config:{}),references,meterMode:mode,hobbs:mode==="Tach"?(f.priorHobbs??null):quickMeter(f.hobbs)}};
}
function ssCanSave(f){
  if([f.hobbs,f.current_tach,f.total_time].some(x=>Number.isNaN(quickMeter(x)))){alert("Enter nonnegative readings or leave blank.");return false;}
  const notes=quickNotes(f);
  for(const n of Object.values(notes)){
    const r=n.rule||{},m=quickMeter(r.months),b=quickMeter(r.base),h=quickMeter(r.interval);
    if(m!=null&&(!Number.isInteger(m)||m<1||m>600)){alert("Enter a whole month interval from 1 to 600 or leave blank.");return false;}
    if((b!=null||h!=null)&&!(b!=null&&b>=0&&h>0&&Number.isFinite(b+h))){alert("Enter both the reading at service and a positive hour interval, or leave both blank.");return false;}
  }
  if(Object.keys(f.quick||{}).some(k=>f.quick[k]&&!notes[k])){
    if(!window.confirm("The configuration changed. Remove service dates that no longer match?"))return false;
  }
  if(Object.values(notes).some(n=>!displayDate(n.date)||n.date>isoToday())){alert("Check service dates. Use today or earlier.");return false;}
  if(f.ss_config&&!ssSaved(f)?.confirmed){
    alert("Review and confirm the aircraft configuration before saving, or cancel your changes.");
    return false;
  }
  return true;
}

function quickMeter(value){
  if(value==null || String(value).trim()==="")return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0?n:NaN;
}
function quickKeys(f){
  const cfg=ssSaved(f);
  const v=cfg?.confirmed?cfg.values:{};
  const oil=v.power==="Electric"||v.power==="Jet"?[]:
    v.engines==="2"?[["left","Left oil service"],["right","Right oil service"]]:[["oil","Oil service"]];
  return [["annual","Last annual inspection"],...oil];
}
function quickNotes(f){
  const result={};
  for(const [key,label] of quickKeys(f)){
    const date=f.quick?.[key];
    if(date)result[key]={label,date,rule:f.rules?.[key]||{}};
  }
  return result;
}
function meterMode(f){return f.mode||"Tach"}
function Hours({f,set}){
  const mode=meterMode(f);
  const input=(key,label)=><label>{label}<input className="input" type="number" step="any" min="0" placeholder="Hours" value={f[key]??""} onChange={e=>set({...f,[key]:e.target.value})}/></label>;
  return <div className="form-grid" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(210px,100%),1fr))"}}>
    <label>Meter<select className="input" value={mode} onChange={e=>set({...f,mode:e.target.value})}>
      {["Tach","Hobbs","Both"].map(x=><option key={x}>{x}</option>)}</select></label>
    {mode!=="Hobbs"&&input("current_tach","Tach hours")}
    {mode!=="Tach"&&input("hobbs","Hobbs hours")}
    {input("total_time","Airframe total time")}
    {f.originalConfig!==undefined&&mode!=="Both"&&<small>Changing the display keeps the other meter’s stored reading.</small>}
  </div>
}
function hoursLabel(p){
 const mode=p.ss_config?.meterMode||"Tach";
 return mode==="Both"?"Tach / Hobbs":mode;
}
function hoursText(p,fmt=x=>x??"—"){
 const mode=hoursLabel(p),t=fmt(p.current_tach),h=fmt(p.ss_config?.hobbs);
 return mode==="Tach"?t:mode==="Hobbs"?h:t+" / "+h;
}
function forecast(key,date,rule={},f={},today=isoToday()){
 if(!date||!displayDate(date))return "";
 const [y,m,d]=date.split("-").map(Number);
 const annual=key==="annual";
 const months=annual?12:Number(rule.months);
 const out=[];
 if(Number.isInteger(months)&&months>0&&months<=600){
   const end=new Date(Date.UTC(y,m-1+months+1,0));
   if(!annual)end.setUTCDate(Math.min(d,end.getUTCDate()));
   const delta=Math.round((+end-Date.parse(today))/86400000);
   out.push("Due "+displayDate(end.toISOString().slice(0,10))+" · "+(delta===0?"Due today":Math.abs(delta)+(Math.abs(delta)===1?" day":" days")+(delta<0?" overdue":" left")));
 }
 const base=quickMeter(rule.base),interval=quickMeter(rule.interval);
 if(!annual&&base!=null&&base>=0&&interval>0&&Number.isFinite(base+interval))
 {
   const basis=rule.basis||"Tach",mode=f.mode||f.ss_config?.meterMode||"Tach";
   const current=quickMeter(basis==="Tach"?f.current_tach:f.hobbs??f.ss_config?.hobbs);
   const left=Number((base+interval-current).toFixed(2));
   const suffix=mode!==basis&&mode!=="Both"||current==null||!Number.isFinite(current)?"Current "+basis+" needed":
     current<base?"Check service reading":left===0?"Due now":Math.abs(left).toFixed(Number.isInteger(left*10)?1:2)+" hrs "+(left<0?"overdue":"left");
   out.push(basis+" due at "+Number((base+interval).toFixed(2))+" h · "+suffix);
 }
 if(out.length===2)out.push("whichever occurs first");
 return out.join(" · ") || "Enter an interval to calculate a target.";
}
function trackingToken(f,key){
 const n=quickNotes(f)[key];
 if(!n||!displayDate(n.date)||n.date>isoToday())return null;
 const r=n.rule,m=quickMeter(r.months),h=quickMeter(r.interval),b=quickMeter(r.base),t=quickMeter(f.current_tach);
 if(key!=="annual"){
   if(m!=null&&!(Number.isInteger(m)&&m>=1&&m<=600))return null;
   if(b!=null||h!=null){
     if(r.basis!=="Tach"||meterMode(f)==="Hobbs"||t==null||b==null||!(t>=b&&h>0))return null;
   }else if(!m)return null;
 }
 return JSON.stringify([f.tail_number,ssIdentity(f),key,n]);
}
function QuickDates({f,set,activate=false}){
 return <section style={{marginBlock:20}}>
  <h3>Recent maintenance</h3>
  <p>You can enter these details now or later. Use your maintenance records to check the suggested due dates.</p>
  {quickKeys(f).map(([key,label])=>{
    const date=f.quick?.[key]||"", rule=f.rules?.[key]||{};
    const basis=rule.basis||(meterMode(f)==="Hobbs"?"Hobbs":"Tach");
    const token=activate&&trackingToken(f,key);
    const update=patch=>set({...f,rules:{...f.rules,[key]:{...rule,basis,...patch}}});
    const number=(k,name)=><label>{name}<input className="input" type="number" min="0" step="any" value={rule[k]??""} onChange={e=>update({[k]:e.target.value})}/></label>;
    return <div key={key} style={{paddingBlock:10}}>
      <div className="form-grid"><label>{key==="annual"?label:"Last "+label.toLowerCase()}
        <input className="input" type="date" max={isoToday()} value={date} onChange={e=>set({...f,quick:{...f.quick,[key]:e.target.value}})}/></label>
      {date&&key!=="annual"&&<>
        {number("months","Calendar interval (months)")}
        <label>Service meter<select className="input" value={basis} onChange={e=>update({basis:e.target.value,base:""})}><option>Tach</option><option>Hobbs</option></select></label>
        {number("base",basis+" at service")}{number("interval","Service interval (hours)")}
      </>}</div>
      {date&&<p style={{color:"#8bcfff"}}>Estimate · {forecast(key,date,{...rule,basis},f)}
        {key==="annual"&&" · If the U.S. 12-calendar-month annual rule applies."}</p>}
      {activate&&date&&(token?<label style={{display:"flex",gap:8,alignItems:"center"}}>
        <input type="checkbox" checked={f.track?.[key]===token} onChange={e=>set({...f,track:{...f.track,[key]:e.target.checked?token:null}})}/>
        Track this maintenance item
      </label>:<small>{basis==="Hobbs"&&rule.interval?"Hobbs intervals are estimates only. Active reminders support calendar dates and tach hours.":"Check the date, interval and applicable tach readings to enable tracking."}</small>)}
    </div>
  })}
  <small>{activate?"Checked items enter the active schedule when you save. Unchecked items stay as estimates.":"These entries are estimates. Manage active reminders in Maintenance."}</small>
 </section>
}
function Estimates({plane}){
 const refs=plane.ss_config?.references||{};
 if(!Object.keys(refs).length)return null;
 return <details open style={{marginBlock:16,padding:12,border:"1px solid #375475",borderRadius:12}}>
   <summary>Estimated due dates · from setup</summary>
   {Object.entries(refs).map(([k,n])=><p key={k}>{n.label} · {forecast(k,n.date,n.rule,plane)}
   {k==="annual"&&" (U.S. annual rule only)"}</p>)}
   <small>Based on setup entries only. These estimates do not update with logged work or change active alerts.</small>
 </details>
}
function QuickAdd({form:f,setForm:set,save,busy}){
  const [step,go]=useState(0);
  const field=(k,title,meter=false)=><label>{title}
    <input className="input" placeholder={title} type={meter?"number":"text"} min={meter?0:undefined} step={meter?"any":undefined}
      value={f[k]} onChange={e=>set({...f,[k]:e.target.value})}/>
  </label>;
  return <fieldset disabled={busy} style={{border:0,minWidth:0,padding:0,margin:0}}>
    <h3>{step?"Aircraft hours":"Add an aircraft"}</h3>
    {!step?<><div className="form-grid">{field("tail_number","Tail number")}{field("make","Make")}{field("model","Model")}</div>
      {f.model.trim()&&<AircraftLibrary form={f} setForm={set}/>}
      <p>Save now to open your dashboard, or add readings and service dates first.</p>
    </>:<>
      <p>{f.tail_number} · {f.make} {f.model}</p>
      <Hours f={f} set={set}/>
      <QuickDates activate f={f} set={set}/>
      <details style={{margin:"16px 0"}}><summary>Serial number and FlightAware link</summary>
      <div className="form-grid">{field("serial_number","Airframe serial number")}{field("flightaware_url","FlightAware URL")}</div></details>
    </>}
    <div className="flight-form-actions">
      <button type="button" className="primary-button" onClick={()=>save(f)}>{busy?"Saving…":step?"Save and continue":"Save and go to dashboard"}</button>
      <button type="button" className="secondary-button" onClick={()=>{if(step||quickIdentity(f))go(step?0:1)}}>{step?"Back":"Add optional details"}</button>
      {!!step&&<button type="button" className="secondary-button" onClick={()=>{if(![f.hobbs,f.current_tach,f.total_time,f.serial_number,f.flightaware_url,...Object.values(f.quick||{})].some(Boolean)||window.confirm("Skip the optional details you entered?"))save({...f,quick:{},rules:{},hobbs:"",current_tach:"",total_time:"",serial_number:"",flightaware_url:""})}}>I’ll do this later</button>}
    </div>
  </fieldset>
}
function quickIdentity(f){
  if(![f.tail_number,f.make,f.model].every(x=>x.trim())){
    alert("Enter a tail number, make and model.");return false;
  }
  return true;
}
function QuickSummary({plane,setup}){
  const notes=Object.values(plane.ss_config?.references||{});
  const cfg=ssSaved(plane);
  const v=cfg?.confirmed?cfg.values:{};
  const topics=["Inspection program","ELT, transponder and IFR equipment if applicable"];
  if(v.power==="Piston")topics.push(v.engines==="2"?"Left and right oil service":"Oil service","Magnetos if installed");
  if(v.prop&&v.prop!=="None")topics.push("Propeller");
  if(v.gear==="Retractable")topics.push("Retractable gear");
  if(v.pressure==="Yes")topics.push("Pressurization");
  return <details className="card" style={{marginBottom:14,padding:18}}>
    <summary style={{cursor:"pointer"}}>Maintenance setup{notes.length?" · Service dates":""}</summary>
    {notes.map(n=><p key={n.label}>{n.label}: {displayDate(n.date)}</p>)}
    {!!notes.length&&<small>Edit maintenance dates and intervals in aircraft details.</small>}
    <p>Review as applicable: {topics.join(" · ")}.</p>
    <button className="secondary-button" onClick={setup}>Review maintenance plan</button>
  </details>
}
