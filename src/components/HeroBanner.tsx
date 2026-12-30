import { Swiper, SwiperSlide } from 'swiper/react'
import { Autoplay, Pagination, EffectFade } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/effect-fade'
import './HeroBanner.css'

interface BannerItem {
  id: number
  title: string
  subtitle: string
  backgroundColor: string
  accentColor: string
  backgroundImage?: string
}

const bannerItems: BannerItem[] = [

  {
    id: 1,
    title: 'Dizzying F.O.G.I.',
    subtitle: '심한 화음 고품질의 락.',
    backgroundColor: 'linear-gradient(135deg, #5a67d8 0%, #764ba2 100%)',
    accentColor: '#a78bfa'
  },
  // {
  //   id: 1,
  //   title: 'Dizzying F.O.G.I.',
  //   subtitle: '심한 화음 고품질의 락.',
  //   backgroundColor: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  //   accentColor: '#a78bfa'
  // },
  // {
  //   id: 2,
  //   title: '신입부원 모집',
  //   subtitle: '당신의 열정을 보여주세요',
  //   backgroundColor: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  //   accentColor: '#f5576c'
  // },
  {
    id: 2,
    title: '',
    subtitle: '',
    backgroundColor: '',
    accentColor: '',
    backgroundImage: '/mainperson.jpg'
  },
  {
    id: 3,
    title: '',
    subtitle: '',
    backgroundColor: '',
    accentColor: '',
    backgroundImage: '/polaroid.jpg'
  },
  {
    id: 4,
    title: '',
    subtitle: '',
    backgroundColor: '',
    accentColor: '',
    backgroundImage: '/legend.jpg'
  },
  {
    id: 5,
    title: '',
    subtitle: '',
    backgroundColor: '',
    accentColor: '',
    backgroundImage: '/sign.jpg'
  },
  {
    id: 6,
    title: '정기 공연 준비 중',
    subtitle: '최고의 무대를 위해 달려갑니다',
    backgroundColor: 'linear-gradient(135deg, #1d6fb8 0%, #0e7490 100%)',
    accentColor: '#00f2fe'
  }
]

export default function HeroBanner() {
  return (
    <div className="hero-banner">
      <Swiper
        modules={[Autoplay, Pagination, EffectFade]}
        effect="fade"
        autoplay={{
          delay: 4000,
          disableOnInteraction: false
        }}
        pagination={{
          clickable: true,
          dynamicBullets: true
        }}
        loop={true}
        className="hero-swiper"
      >
        {bannerItems.map((item) => (
          <SwiperSlide key={item.id}>
            <div
              className="hero-slide"
              style={{
                background: item.backgroundImage
                  ? `url(${item.backgroundImage}) center/cover no-repeat`
                  : item.backgroundColor
              }}
            >
              {item.title && (
                <div className="hero-content">
                  <h2 className="hero-title">{item.title}</h2>
                  <p className="hero-subtitle">{item.subtitle}</p>
                </div>
              )}
              <div
                className="hero-decoration"
                style={{ borderColor: item.accentColor }}
              />
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
    </div>
  )
}
