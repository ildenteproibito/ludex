const items = ['Steam', 'Epic', 'GOG', 'Xbox', 'Custom']

export function Marquee() {
  const row = [...items, ...items, ...items, ...items]
  return (
    <div className="marquee-wrap" aria-hidden="true">
      <span className="marquee-label">Stores</span>
      <div className="marquee">
        <div className="marquee-track">
          {row.map((item, index) => (
            <span className="marquee-item" key={`${item}-${index}`}>
              {item}
              <span className="marquee-sep">/</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
