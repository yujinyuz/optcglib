import { useEffect } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAppStore } from '../store'

/** A card link opens the card over the home page, as if clicked there. */
export default function CardDetail() {
  const { id } = useParams<{ id: string }>()
  const artLanguage = useSearchParams()[0].get('lang') === 'japanese' ? 'japanese' : 'english'
  const navigate = useNavigate()
  useEffect(() => {
    navigate('/', { replace: true }) // first: the modal then puts the card's address on top of it
    useAppStore.getState().setSelectedCard({ id: id!, artLanguage })
  }, [id, artLanguage, navigate])
  return null
}
