"use client";
import {useState} from "react";
import Image from "next/image";
import Link from "next/link";
import {ArrowRight,ArrowUpRight,Check,CheckCheck,CirclePlay,MessageCircle,Users,QrCode,Bell,Flower,ShieldCheck} from "lucide-react";
import {SiteHeader,categories} from "@/components/public/SiteHeader";
import {SiteFooter} from "@/components/public/SiteFooter";
import Gallery from "@/components/public/Gallery";
import PlanCatalog from "@/components/public/PlanCatalog";
import {useAuth} from "@/lib/auth/context";
import "./home.css";

function GuestDemo({hindi}:{hindi:boolean}){
const [step,setStep]=useState(0);
const [reply,setReply]=useState("");
const t=(hi:string,en:string)=>hindi?hi:en;
return <section className="band split" id="demo">
<div><small>{t("इंटरैक्टिव डेमो","Interactive demo")}</small>
<h2>{t("अतिथि का अनुभव","See what your guests see")}</h2>
<p>{t("निमंत्रण खोलें, जवाब दें और नमूना पास देखें। कोई जवाब भेजा नहीं जाएगा।","Open the invitation, try an RSVP and view a sample entry pass. Your reply stays in this demo.")}</p>
<div className="chips">{[t("निमंत्रण","Invitation"),"RSVP",t("पास","Guest pass")].map((name,i)=><button key={name} aria-pressed={step===i} onClick={()=>setStep(i)}>{name}</button>)}</div></div>
<div className="phone"><div key={step}>
<Flower size={40} strokeWidth={1.25}/>
{step===0?<><small>{t("शुभ विवाह","Together with their families")}</small><h3>{t("आरव और मीरा","Aarav & Meera")}</h3><p>{t("१४ फ़रवरी २०२७ · जयपुर","14 February 2027 · Jaipur")}</p><button className="solidBtn" onClick={()=>setStep(1)}>{t("जवाब दें","Respond to invitation")}</button></>:step===1?<><h3>{t("क्या आप आएंगे?","Will you join us?")}</h3>
{[t("हाँ","I’ll attend"),t("नहीं","I can’t make it")].map((label,i)=><button key={label} className="outlineBtn" aria-pressed={reply===String(i)} onClick={()=>{setReply(String(i));if(!i)setStep(2)}}>{label}</button>)}
{reply==="1"&&<p role="status">{t("आपके जवाब के लिए धन्यवाद","Thank you for letting us know.")}</p>}</>:<><h3>{t("नमूना पास","Sample pass")}</h3><QrCode size={94}/><b>{t("आरव और मीरा","Aarav & Meera")}</b><p>{t("प्रवेश के लिए मान्य नहीं","Demo only · Invalid for entry")}</p></>}
</div></div></section>
}
export default function Home(){
const [hindi,setHindi]=useState(false);
const {isAuthenticated}=useAuth();
const t=(hi:string,en:string)=>hindi?hi:en;
  const faq = [
    [
      t("NimantranAI क्या है?", "What is NimantranAI?"),
      t(
        "यह निमंत्रण भेजने, अतिथियों के जवाब देखने और प्रवेश प्रबंधन का एक प्लेटफ़ॉर्म है।",
        "NimantranAI helps organizers send invitations, track replies and check guests in.",
      ),
    ],
    [
      t("अतिथि प्रबंधन कैसे काम करता है?", "How does guest management work?"),
      t(
        "अतिथियों को जोड़ें या सूची आयात करें, समूह बनाएं और उनके जवाब देखें।",
        "Add guests individually or import a list, organize groups and review replies.",
      ),
    ],
    [
      t("कौन से आयोजन कर सकते हैं?", "What types of events can I manage?"),
      t(
        "विवाह, जन्मदिन, कॉर्पोरेट सम्मेलन और आध्यात्मिक कार्यक्रम आयोजित कर सकते हैं।",
        "You can organize weddings, parties, conferences and spiritual gatherings.",
      ),
    ],
    [
      t("क्या मैं उपस्थिति देख सकता हूँ?", "Can I track RSVPs and attendance?"),
      t(
        "हाँ। RSVP में जवाब देखें और चेक-इन पर QR पास स्कैन करें।",
        "Yes. Review responses in RSVP and scan QR passes to record arrivals.",
      ),
    ],
    [
      t(
        "क्या WhatsApp पर निमंत्रण भेज सकते हैं?",
        "Can I send invitations via WhatsApp?",
      ),
      t(
        "हाँ। WhatsApp सेटअप के बाद उपलब्ध क्रेडिट से निमंत्रण भेजें।",
        "Yes. Once WhatsApp is configured, you can send invitations using available credits.",
      ),
    ],
    [
      t("प्लान कैसे चुनें?", "How do I choose a plan?"),
      t(
        "अतिथियों की सीमा, अवधि और WhatsApp क्रेडिट की तुलना करें।",
        "Compare guest limits, validity and WhatsApp credits on the pricing page.",
      ),
    ],
  ];
const create=<Link className="solidBtn" href={isAuthenticated?"/dashboard/events":"/signup"}>{t("आयोजन बनाएं","Create your event")} <ArrowRight size={18}/></Link>
const events=hindi?["विवाह","उत्सव","कॉर्पोरेट आयोजन","धार्मिक आयोजन"]:["Weddings","Celebrations","Corporate events","Spiritual events"];
const steps=hindi?["आयोजन और तारीख चुनें","निमंत्रण सजाएं","अतिथियों को भेजें","जवाब देखें और स्वागत करें"]:["Set your date and venue","Personalize your invitation","Import and invite guests","Track replies and check in"];
return <div className="nim" lang={hindi?"hi":"en"} id="home">
<SiteHeader hindi={hindi} toggle={()=>setHindi(!hindi)}/>
<main>
<div className="ivory"><section className="band hero">
<div>
<small><Flower size={19}/>{t("आयोजन का आधुनिक तरीका","The modern way to celebrate")}</small>
<h1>{t("सुंदर निमंत्रण।","Beautiful invitations.")}<br/><em>{t("सहज आयोजन।","Effortless celebrations.")}</em></h1>
<p>{t("व्यक्तिगत निमंत्रण बनाएं, WhatsApp पर भेजें, जवाब देखें और हर अतिथि का स्वागत करें।","Create personal invitations, connect on WhatsApp, track RSVPs and welcome every guest in one place.")}</p>
<div className="actions">{create}<a className="outlineBtn" href="#demo"><CirclePlay size={20}/>{t("डेमो देखें","Try the demo")}</a></div>
<div className="perks"><Check/>{t("निःशुल्क शुरुआत","Free plan available")}<Check/>{t("कार्ड ज़रूरी नहीं","No card needed to sign up")}</div>
</div>
<figure><Image unoptimized priority src="/nimantran/hero.webp" alt={t("निमंत्रण और डैशबोर्ड का उदाहरण","Example invitation, WhatsApp message, RSVP and event dashboard")} width={614} height={329}/>
<figcaption><MessageCircle/><div>WhatsApp <CheckCheck size={16}/><span>{t("निमंत्रण भेजा गया · डेमो","Invitation delivered · Demo")}</span></div></figcaption></figure>
</section></div>
<section id="events" className="band">
<h2>{t("अपना अवसर चुनें","Choose your occasion")}</h2>
<div className="occasions">{events.map((name,i)=><Link key={name} id={"event"+i} href={"/events?type="+categories[i]}><Image unoptimized fill src={"/nimantran/tile"+i+".webp"} alt=""/><span>{name}<ArrowUpRight/></span></Link>)}</div>
</section>
<div className="ivory"><Gallery hindi={hindi}/></div>
<section className="band" id="features"><h2>{t("आयोजन की हर ज़रूरत","Everything your event needs")}</h2>
<div className="bento">{([
[MessageCircle,"WhatsApp",t("व्यक्तिगत संदेश भेजें और डिलीवरी की स्थिति देखें।","Send personal invitations and see delivery updates as they arrive.")],
[Users,t("अतिथि समूह","Guest groups"),t("परिवार और दोस्तों की सूची बनाएं।","Import contacts and group families together.")],
[Bell,t("रिमाइंडर","Scheduled reminders"),t("समय पर याद दिलाएं।","Schedule a follow-up before the big day.")],
[QrCode,t("QR प्रवेश","QR check-in"),t("पास स्कैन करें और उपस्थिति देखें।","Scan each guest’s pass and keep a record of arrivals.")]
] as const).map(([Icon,title,body])=><article key={title}><Icon/><h3>{title}</h3><p>{body}</p></article>)}</div></section>
<div className="dark"><section className="band" id="guide"><h2>{t("कैसे काम करता है","How it works")}</h2><ol>{steps.map((s,i)=><li key={s}><b>0{i+1}</b>{s}</li>)}</ol></section></div>
<GuestDemo hindi={hindi}/>
<div className="ivory"><section className="band split" id="overview"><div><small>{t("आयोजक","For organizers")}</small><h2>{t("एक नज़र में आयोजन","Your event at a glance")}</h2><p>{t("जानें कौन आ रहा है और किसे रिमाइंडर भेजना है।","See who’s coming and who still needs a reminder before you finalize the guest list.")}</p></div>
<article className="metrics"><b>{t("विवाह · नमूना आँकड़े","Wedding overview · Sample data")}</b><div>{[350,248,82,20].map((n,i)=><div key={n}><strong>{n}</strong>{(hindi?["अतिथि","आएंगे","बाकी","नहीं आएंगे"]:["Guests","Attending","Pending","Declined"])[i]}</div>)}</div><div className="bar"/></article></section></div>
<section className="band" id="pricing"><h2>{t("अपना प्लान चुनें","Choose your plan")}</h2><PlanCatalog hindi={hindi}/><Link className="outlineBtn" href={hindi?"/pricing?lang=hi":"/pricing"}>{t("सभी प्लान देखें","Compare all plans")} →</Link></section>
<div className="ivory" id="about"><section className="band" id="faq"><ShieldCheck className="mx-auto mb-4"/><h2>{t("अक्सर पूछे जाने वाले सवाल","Frequently asked questions")}</h2>
{[...faq,[t("डेटा की जानकारी कहाँ मिलेगी?","How is guest information handled?"),t("हमारी गोपनीयता नीति पढ़ें।","Read how we handle contact details and event information.")]].map(([q,a],i)=><details key={q}><summary>{q}</summary><p>{a} {i===faq.length&&<Link className="underline" href="/privacy">{t("गोपनीयता नीति","Privacy policy")}</Link>}</p></details>)}</section></div>
<div className="dark"><section className="band ending"><Flower className="mx-auto mb-5"/><h2>{t("शुरुआत एक निमंत्रण से करें","Start with an invitation")}</h2>{create}</section></div>
</main>
<SiteFooter hindi={hindi}/>
</div>
}
