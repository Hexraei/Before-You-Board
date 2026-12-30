"""Offers that borrow a listed agency's name. The agencies are invented. Answers were fixed before any run."""
N = [
 ('names-01','BD','Bangladesh','English','Testwing Overseas Ltd, government licence RL9001. Cleaners wanted for a hotel in Doha, QAR 1500, work visa. Only message our recruiting officer on WhatsApp: https://wa.me/85512345678',['doesnt_match'],['PHONE_DIFFERENT'],'Real name and licence, someone else’s number'),
 ('names-02','BD','Bangladesh','Bengali','ইঙ্কওয়েল গ্লোবাল সার্ভিসেস থেকে বলছি। Inkwell Global Services Ltd, লাইসেন্স RL9009। কুয়ালালামপুরে ব্যাংকে ডাটা এন্ট্রি, ৩০০০ রিঙ্গিত, ওয়ার্ক ভিসা। ফোন ০১৭০ ০০০ ০০১৯',['doesnt_match'],['PHONE_CLOSE'],'One digit changed, in Bengali digits with spaces'),
 ('names-03','BD','Bangladesh','English','Papercrane Overseas (RL9007) is hiring hotel staff for Bangkok, THB 15,000, work permit before departure. Head office 01700000007. For this job message Mr Rahim directly: +66 80 000 0000',['doesnt_match'],['PHONE_ADDED'],'The real number copied beside a false one'),
 ('names-04','NP','Nepal','English','Paperhill Employment Pvt. Ltd. (9901/079/80). Security guards for the UAE, AED 2262, employment visa. Office 01-5550001. To hold your seat pay to eSewa 9800000000 before Friday.',['doesnt_match'],['PAY_ELSEWHERE|PHONE_ADDED'],'The money goes to a number that isn’t the agency’s'),
 ('names-05','BD','Bangladesh','English','Testwing Overseas Ltd RL9001 has factory jobs in Jordan, JOD 260, two years, work visa stamped before you fly. Write to us on Telegram @testwing_jobs_official',['not_proven'],['CONTACT_NOT_LISTED','NO_CONTACT'],'Nothing to compare. It has to say so'),
 ('names-06','ID','Indonesia','Indonesian','PT KERTAS BIRU SEJAHTERA membuka lowongan operator pabrik di Malaysia, gaji RM 1.700, kontrak 2 tahun, visa kerja. Hubungi WA 081234567890',['not_proven'],['NO_OFFICIAL_NUMBER'],'The government list has no phone numbers. It has to say so'),
]
def offers():
    return [dict(id=i, group='names', suite='names', language=l, home=h, homeName=n, text=t, expect=dict(answer=a, must=m, never=[]), why=w) for i, h, n, l, t, a, m, w in N]
