const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const offerId = params.get("offer");

function money(value) {
  return new Intl.NumberFormat("kk-KZ").format(Number(value)) + " ₸";
}
function cleanPhone(value) {
  return String(value || "").replace(/\D/g, "");
}
function showError(message) {
  $("#formError").textContent = message;
}

async function createOffer(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const phone = cleanPhone(data.get("whatsapp"));
  if (phone.length < 10 || phone.length > 15) {
    showError("WhatsApp нөмірін халықаралық форматта енгізіңіз.");
    return;
  }
  const button = $("#submitBtn");
  button.disabled = true;
  button.textContent = "Сақталуда…";
  showError("");
  try {
    const response = await fetch("/api/offers", { method: "POST", body: data });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Сметаны сақтау мүмкін болмады.");
    const link = new URL(location.pathname, location.origin);
    link.searchParams.set("offer", result.id);
    const whatsappUrl = "https://wa.me/" + phone + "?text=" + encodeURIComponent(link.toString());
    location.href = whatsappUrl;
  } catch (error) {
    showError(error.message || "Қате шықты. Қайта көріңіз.");
    button.disabled = false;
    button.textContent = "Смета жасау және WhatsApp ашу";
  }
}

async function loadOffer() {
  $("#createView").hidden = true;
  $("#loading").hidden = false;
  try {
    const response = await fetch("/api/offers/" + encodeURIComponent(offerId));
    const offer = await response.json();
    if (!response.ok) throw new Error(offer.error || "Смета табылмады.");
    $("#offerTitle").textContent = "Телефон сметасы";
    $("#offerAddress").textContent = offer.address || "";
    $("#offerModel").textContent = offer.model;
    $("#offerMemory").textContent = offer.memory;
    $("#offerPrice").textContent = money(offer.price);
    $("#offerNotes").textContent = offer.notes || "—";
    $("#offerNotesRow").hidden = !offer.notes;
    $("#offerPhotos").innerHTML = "";
    for (const n of [1, 2]) {
      const img = document.createElement("img");
      img.src = "/api/offers/" + encodeURIComponent(offerId) + "/photo/" + n;
      img.alt = "Телефон фотосы " + n;
      img.loading = "lazy";
      $("#offerPhotos").append(img);
    }
    $("#loading").hidden = true;
    $("#offerView").hidden = false;
    window.setTimeout(() => { $("#saleQuestion").hidden = false; }, 1200);
  } catch (error) {
    $("#loading").textContent = error.message || "Сметаны ашу мүмкін болмады.";
  }
}

async function answerOffer(answer) {
  const buttons = document.querySelectorAll("[data-answer]");
  buttons.forEach((button) => button.disabled = true);
  try {
    const response = await fetch("/api/offers/" + encodeURIComponent(offerId) + "/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Жауапты сақтау мүмкін болмады.");
    $("#answerResult").textContent = answer === "yes" ? "Жауабыңыз жіберілді. Рақмет!" : "Жауабыңыз сақталды.";
  } catch (error) {
    $("#answerResult").textContent = error.message;
    buttons.forEach((button) => button.disabled = false);
  }
}

if (offerId) {
  loadOffer();
} else {
  $("#offerForm").addEventListener("submit", createOffer);
}
document.querySelectorAll("[data-answer]").forEach((button) => {
  button.addEventListener("click", () => answerOffer(button.dataset.answer));
});